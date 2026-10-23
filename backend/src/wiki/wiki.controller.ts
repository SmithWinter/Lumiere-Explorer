import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { createReadStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Response } from "express";

import { AdminGuard } from "../auth/admin.guard";
import { AuthGuard } from "../auth/auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../common/types";
import { MAX_BACKUP_UPLOAD_BYTES, BackupService } from "../database/backup/backup.service";
import { formatWorkspaceBackupContentDisposition } from "../database/backup/shared/backup-file-name";
import { wikiDataDirectory } from "../common/storage-path";
import { StagedUploadCleanupInterceptor, stagedUploadStorage } from "../common/staged-upload";
import { CreateCategoryDto } from "./dto/create-category.dto";
import { CreateFlowDto } from "./dto/create-flow.dto";
import { ExportBackupDto } from "./dto/export-backup.dto";
import { InspectBackupDto } from "./dto/inspect-backup.dto";
import { UpdateCategoryDto } from "./dto/update-category.dto";
import { UpdateFlowDetailsDto } from "./dto/update-flow-details.dto";
import { PasteItemsDto } from "./dto/paste-items.dto";
import { RestoreBackupDto } from "./dto/restore-backup.dto";
import { CreateMarkdownDocumentDto } from "./dto/create-markdown-document.dto";
import { UploadDocumentDto } from "./dto/upload-document.dto";
import { UpdateDocumentDto } from "./dto/update-document.dto";
import { TrashItemDto } from "./dto/trash-item.dto";
import { SearchIndexQueryDto } from "./search/search-index.dto";
import { SearchIndexService } from "./search/search-index.service";
import { MAX_WIKI_UPLOAD_BYTES } from "./uploads/upload-limits";
import { WikiService } from "./wiki.service";

const backupStorage = diskStorage({
  destination: (_request, _file, callback) => {
    const directory = path.join(wikiDataDirectory(), ".backup-imports");
    void mkdir(directory, { recursive: true })
      .then(() => callback(null, directory))
      .catch((error: unknown) => callback(error instanceof Error ? error : new Error("Không thể tạo thư mục tải lên bản sao lưu."), directory));
  },
  filename: (_request, _file, callback) => {
    callback(null, `backup-${randomUUID()}.upload`);
  },
});

@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiController {
  constructor(
    private readonly wikiService: WikiService,
    private readonly backupService: BackupService,
    private readonly searchIndex: SearchIndexService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  async getWorkspace(@CurrentUser() user: AuthUser) {
    await this.backupService.recoverPendingRestore();
    return this.wikiService.getWorkspace(user);
  }

  @Get("search")
  search(@Query() query: SearchIndexQueryDto) {
    return this.searchIndex.search(query);
  }

  @Post("categories")
  @UseGuards(AuthGuard, AdminGuard)
  createCategory(@CurrentUser() user: AuthUser, @Body() body: CreateCategoryDto) {
    return { category: this.wikiService.createCategory(user, body) };
  }

  @Patch("categories/:id")
  @UseGuards(AuthGuard, AdminGuard)
  updateCategory(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: UpdateCategoryDto) {
    return { category: this.wikiService.updateCategory(user, id, body) };
  }

  @Delete("categories/:id")
  @UseGuards(AuthGuard, AdminGuard)
  async deleteCategory(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const category = await this.wikiService.deleteCategory(user, id);
    return {
      deletedCategoryId: category.id,
      trashedCategoryIds: category.trashedCategoryIds,
      trashedFlowIds: category.trashedFlowIds,
      trashedDocumentIds: category.trashedDocumentIds,
      ...this.wikiService.getWorkspace(user),
    };
  }

  @Get("trash")
  @UseGuards(AuthGuard, AdminGuard)
  getTrash() {
    return this.wikiService.getTrash();
  }

  @Post("trash/restore")
  @UseGuards(AuthGuard, AdminGuard)
  async restoreTrash(@CurrentUser() user: AuthUser, @Body() body: TrashItemDto) {
    const restored = await this.wikiService.restoreTrashItem(user, body.kind, body.id);
    return { restored, ...this.wikiService.getWorkspace(user) };
  }

  @Delete("trash/items/:kind/:id")
  @UseGuards(AuthGuard, AdminGuard)
  async purgeTrashItem(@CurrentUser() user: AuthUser, @Param("kind") kind: TrashItemDto["kind"], @Param("id") id: string) {
    if (!["category", "flow", "document"].includes(kind)) {
      throw new BadRequestException("Loại mục trong Trash không hợp lệ.");
    }
    const purged = await this.wikiService.purgeTrashItem(user, kind, id);
    return { purged, ...this.wikiService.getWorkspace(user) };
  }

  @Delete("trash")
  @UseGuards(AuthGuard, AdminGuard)
  async emptyTrash(@CurrentUser() user: AuthUser) {
    const purged = await this.wikiService.emptyTrash(user);
    return { purged, ...this.wikiService.getWorkspace(user) };
  }

  @Post("items/paste")
  @UseGuards(AuthGuard, AdminGuard)
  async pasteItems(@CurrentUser() user: AuthUser, @Body() body: PasteItemsDto) {
    return this.wikiService.pasteItems(user, body);
  }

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

  @Post("documents/markdown")
  @UseGuards(AuthGuard, AdminGuard)
  async createMarkdownDocument(@CurrentUser() user: AuthUser, @Body() body: CreateMarkdownDocumentDto) {
    return { document: await this.wikiService.createMarkdownDocument(user, body) };
  }

  @Post("documents")
  @UseGuards(AuthGuard, AdminGuard)
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async uploadDocument(
    @CurrentUser() user: AuthUser,
    @Body() body: UploadDocumentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException("Vui lòng chọn tệp PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.");
    }
    return { document: await this.wikiService.uploadDocument(user, body, file) };
  }

  @Patch("documents/:id")
  @UseGuards(AuthGuard, AdminGuard)
  async updateDocument(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: UpdateDocumentDto) {
    return { document: await this.wikiService.updateDocument(user, id, body) };
  }

  @Delete("documents/:id")
  @UseGuards(AuthGuard, AdminGuard)
  async deleteDocument(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const document = await this.wikiService.deleteDocument(user, id);
    return {
      deletedDocumentId: document.id,
      trashedDocumentId: document.id,
      ...this.wikiService.getWorkspace(user),
    };
  }

  @Get("documents/:id/content")
  async viewDocument(@Param("id") id: string, @Res({ passthrough: true }) response: Response) {
    const result = await this.wikiService.getDocumentFile(id);
    response.setHeader("Content-Type", result.document.mimeType);
    response.setHeader("Content-Length", String(result.sizeBytes));
    response.setHeader("Content-Disposition", "inline");
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(createReadStream(result.filePath));
  }

  @Get("documents/:id/download")
  async downloadDocument(@Param("id") id: string, @Res({ passthrough: true }) response: Response) {
    const result = await this.wikiService.getDocumentFile(id);
    const fileName = result.document.originalFileName.replace(/["\\\r\n]/g, "_");
    response.setHeader("Content-Type", result.document.mimeType);
    response.setHeader("Content-Length", String(result.sizeBytes));
    response.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(createReadStream(result.filePath));
  }

  @Post("flows")
  @UseGuards(AuthGuard, AdminGuard)
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async createFlow(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateFlowDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException("Vui lòng chọn một tệp .archify.");
    }
    return { flow: await this.wikiService.createFlow(user, { ...body, file }) };
  }

  @Post("flows/inspect")
  @UseGuards(AuthGuard, AdminGuard)
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async inspectFlow(@UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) {
      throw new BadRequestException("Vui lòng chọn một tệp .archify để kiểm tra.");
    }
    return { inspection: await this.wikiService.inspectFlow(file) };
  }

  @Put("flows/:id")
  @UseGuards(AuthGuard, AdminGuard)
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async updateFlow(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException("Vui lòng chọn File .archify mới cho File Archify.");
    }
    return { flow: await this.wikiService.updateFlow(user, id, { file }) };
  }

  @Patch("flows/:id")
  @UseGuards(AuthGuard, AdminGuard)
  async updateFlowDetails(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: UpdateFlowDetailsDto) {
    return { flow: await this.wikiService.updateFlowDetails(user, id, body) };
  }

  @Delete("flows/:id")
  @UseGuards(AuthGuard, AdminGuard)
  async deleteFlow(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const flow = await this.wikiService.deleteFlow(user, id);
    return {
      deletedFlowId: flow.id,
      trashedFlowId: flow.id,
      ...this.wikiService.getWorkspace(user),
    };
  }

  @Post("flows/:id/extract")
  @UseGuards(AuthGuard, AdminGuard)
  async extractFlow(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return { flow: await this.wikiService.extractExistingFlow(user, id) };
  }

  @Get("flows/:id/download")
  async downloadFlow(@Param("id") id: string, @Res({ passthrough: true }) response: Response) {
    const result = await this.wikiService.getFlowArchive(id);
    const fileName = result.flow.originalFileName.replace(/["\\\r\n]/g, "_");
    response.setHeader("Content-Type", "application/zip");
    response.setHeader("Content-Length", String(result.sizeBytes));
    response.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(createReadStream(result.filePath));
  }

  @Get("flows/:id/view")
  async viewFlow(
    @Param("id") id: string,
    @Query("controls") controls: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.wikiService.getFlowEntrypoint(id, { showZoomControls: controls === "zoom" });
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.setHeader("Content-Length", String(result.html.byteLength));
    response.setHeader("Content-Disposition", "inline");
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("Content-Security-Policy", "sandbox allow-scripts");
    return new StreamableFile(result.html);
  }
}
