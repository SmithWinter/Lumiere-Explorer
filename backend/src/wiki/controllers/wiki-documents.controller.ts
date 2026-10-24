import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import { FileLoggerService } from "../../common/file-logger.service";
import { sendStoredFile, storedFileAt } from "../../common/stored-file-response";
import type { AuthUser } from "../../common/types";
import { StagedUploadCleanupInterceptor, stagedUploadStorage } from "../../common/staged-upload";
import { CreateMarkdownDocumentDto } from "../dto/create-markdown-document.dto";
import { UploadDocumentDto } from "../dto/upload-document.dto";
import { UpdateDocumentDto } from "../dto/update-document.dto";
import { MultipartUploadAdmissionGuard, UploadAdmission } from "../../uploads/multipart-upload-admission.guard";
import { UploadSessionsService } from "../../uploads/upload-sessions.service";
import { MAX_WIKI_UPLOAD_BYTES } from "../uploads/upload-limits";
import { WikiService } from "../wiki.service";

@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiDocumentsController {
  constructor(
    private readonly wikiService: WikiService,
    private readonly logger: FileLoggerService,
    private readonly uploads: UploadSessionsService,
  ) {}

  @Post("documents/markdown")
  @UseGuards(AuthGuard, AdminGuard)
  async createMarkdownDocument(@CurrentUser() user: AuthUser, @Body() body: CreateMarkdownDocumentDto) {
    return { document: await this.wikiService.createMarkdownDocument(user, body) };
  }

  @Post("documents")
  @UseGuards(AuthGuard, AdminGuard, MultipartUploadAdmissionGuard)
  @UploadAdmission("document")
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async uploadDocument(
    @CurrentUser() user: AuthUser,
    @Body() body: UploadDocumentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    const { uploadId, ...details } = body;
    return this.uploads.withUpload(
      user,
      {
        uploadId,
        file,
        kinds: ["document"],
        afterSuccess: "release",
        missingFileMessage: "Vui lòng chọn tệp PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.",
      },
      async (source) => ({ document: await this.wikiService.uploadDocument(user, details, source) }),
    );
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
  async viewDocument(@Param("id") id: string, @Res() response: Response) {
    const result = await this.wikiService.getDocumentFile(id);
    await sendStoredFile(
      response,
      storedFileAt(result.filePath, result.document.originalFileName, result.document.mimeType),
      "inline",
      this.logger,
    );
  }

  @Get("documents/:id/download")
  async downloadDocument(@Param("id") id: string, @Res() response: Response) {
    const result = await this.wikiService.getDocumentFile(id);
    await sendStoredFile(
      response,
      storedFileAt(result.filePath, result.document.originalFileName, result.document.mimeType),
      "attachment",
      this.logger,
    );
  }
}
