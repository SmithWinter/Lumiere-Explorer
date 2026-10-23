import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { createReadStream } from "node:fs";
import { rm } from "node:fs/promises";
import type { Response } from "express";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { formatWorkspaceBackupContentDisposition } from "../../database/backup/shared/backup-file-name";
import { ExportBackupDto } from "../dto/export-backup.dto";
import { InspectBackupDto } from "../dto/inspect-backup.dto";
import { RestoreBackupDto } from "../dto/restore-backup.dto";
import { WikiService } from "../wiki.service";
import { BackupService, MAX_BACKUP_UPLOAD_BYTES } from "../../database/backup/backup.service";
import { SearchIndexService } from "../search/search-index.service";
import { AuditService } from "../../audit/audit.service";
import { backupStorage } from "./backup-upload-storage";

@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiBackupController {
  constructor(
    private readonly wikiService: WikiService,
    private readonly backupService: BackupService,
    private readonly searchIndex: SearchIndexService,
    private readonly auditService: AuditService,
  ) {}

  @Post("database/export")
  @UseGuards(AuthGuard, AdminGuard)
  async exportDatabase(
    @CurrentUser() user: AuthUser,
    @Body() body: ExportBackupDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const artifact = await this.backupService.createWorkspaceBackup(body);
    this.auditService.record({
      actorId: user.id,
      action: "backup.exported",
      entityKind: "backup",
      metadata: { categories: artifact.counts.categories, flows: artifact.counts.flows, documents: artifact.counts.documents, encrypted: artifact.encrypted, fileName: artifact.fileName },
    });
    const stream = createReadStream(artifact.path);
    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) {
        return;
      }
      cleanedUp = true;
      void this.backupService.cleanupArtifact(artifact);
    };
    stream.once("close", cleanup);
    stream.once("error", cleanup);
    response.setHeader("Content-Type", "application/octet-stream");
    response.setHeader("Content-Length", String(artifact.sizeBytes));
    response.setHeader("Content-Disposition", formatWorkspaceBackupContentDisposition(artifact.fileName));
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(stream);
  }

  @Post("database/export/prepare")
  @UseGuards(AuthGuard, AdminGuard)
  prepareDatabase(@CurrentUser() user: AuthUser, @Body() body: ExportBackupDto) {
    return this.backupService.prepareWorkspaceBackup(body, user.id).then((result) => {
      this.auditService.record({
        actorId: user.id,
        action: "backup.prepared",
        entityKind: "backup",
        metadata: { sizeBytes: result.sizeBytes, encrypted: Boolean(body.password), fileName: result.fileName },
      });
      return result;
    });
  }

  @Get("database/export/download/:token")
  @UseGuards(AuthGuard, AdminGuard)
  async downloadPreparedDatabase(
    @CurrentUser() user: AuthUser,
    @Param("token") token: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const artifact = await this.backupService.takePreparedBackup(token, user.id);
    const stream = createReadStream(artifact.path);
    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) {
        return;
      }
      cleanedUp = true;
      void this.backupService.cleanupArtifact(artifact);
    };
    stream.once("close", cleanup);
    stream.once("error", cleanup);
    response.setHeader("Content-Type", "application/octet-stream");
    response.setHeader("Content-Length", String(artifact.sizeBytes));
    response.setHeader("Content-Disposition", formatWorkspaceBackupContentDisposition(artifact.fileName));
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(stream);
  }

  @Post("database/inspect")
  @UseGuards(AuthGuard, AdminGuard)
  @UseInterceptors(FileInterceptor("file", {
    storage: backupStorage,
    limits: { fileSize: MAX_BACKUP_UPLOAD_BYTES },
  }))
  async inspectDatabase(
    @CurrentUser() user: AuthUser,
    @Body() body: InspectBackupDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file?.path) {
      throw new BadRequestException("Vui lòng chọn tệp sao lưu .tar, .tar.gz hoặc .tar.gz.enc.");
    }
    try {
      return await this.backupService.inspectBackup(file.path, body?.password, user.id);
    } finally {
      await rm(file.path, { force: true }).catch(() => undefined);
    }
  }

  @Post("database/restore")
  @UseGuards(AuthGuard, AdminGuard)
  async restoreDatabase(@CurrentUser() user: AuthUser, @Body() body: RestoreBackupDto) {
    const result = await this.backupService.restoreWorkspace({
      previewToken: body.previewToken,
      ownerId: user.id,
    });
    await this.searchIndex.rebuildIndex();
    this.wikiService.invalidateWorkspaceCache();
    this.auditService.record({
      actorId: user.id,
      action: "backup.restored",
      entityKind: "backup",
      metadata: { categories: result.after.categories, flows: result.after.flows, documents: result.after.documents },
    });
    return result;
  }
}
