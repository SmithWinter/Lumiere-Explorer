import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { createReadStream } from "node:fs";
import type { Response } from "express";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { StagedUploadCleanupInterceptor, stagedUploadStorage } from "../../common/staged-upload";
import { CreateMarkdownDocumentDto } from "../dto/create-markdown-document.dto";
import { UploadDocumentDto } from "../dto/upload-document.dto";
import { UpdateDocumentDto } from "../dto/update-document.dto";
import { MAX_WIKI_UPLOAD_BYTES } from "../uploads/upload-limits";
import { WikiService } from "../wiki.service";

@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiDocumentsController {
  constructor(
    private readonly wikiService: WikiService,
  ) {}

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
}
