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
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import { FileLoggerService } from "../../common/file-logger.service";
import { sendStoredFile, storedFileAt } from "../../common/stored-file-response";
import type { AuthUser } from "../../common/types";
import { StagedUploadCleanupInterceptor, stagedUploadStorage } from "../../common/staged-upload";
import { ApiErrorResponses, ApiFileResponse, ApiMultipartBody, ApiSessionAuth } from "../../common/api-docs";
import { DeleteDocumentResponseDto, WikiDocumentResponseDto } from "../dto/wiki-response.dto";
import { UploadDocumentDto } from "../dto/upload-document.dto";
import { UpdateDocumentDto } from "../dto/update-document.dto";
import { MultipartUploadAdmissionGuard, UploadAdmission } from "../../uploads/multipart-upload-admission.guard";
import { UploadSessionsService } from "../../uploads/upload-sessions.service";
import { MAX_WIKI_UPLOAD_BYTES } from "../uploads/upload-limits";
import { WikiService } from "../wiki.service";

@ApiTags("wiki")
@ApiSessionAuth()
@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiDocumentsController {
  constructor(
    private readonly wikiService: WikiService,
    private readonly logger: FileLoggerService,
    private readonly uploads: UploadSessionsService,
  ) {}

  @Post("documents")
  @UseGuards(AuthGuard, AdminGuard, MultipartUploadAdmissionGuard)
  @ApiMultipartBody(UploadDocumentDto, "file", { json: true })
  @ApiCreatedResponse({ type: WikiDocumentResponseDto })
  @ApiErrorResponses(400, 403, 409, 413, 429, 503, 507)
  @UploadAdmission("document")
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async uploadDocument(
    @CurrentUser() user: AuthUser,
    @Body() body: UploadDocumentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<WikiDocumentResponseDto> {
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
  @ApiOkResponse({ type: WikiDocumentResponseDto })
  @ApiErrorResponses(400, 403, 404, 409)
  async updateDocument(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() body: UpdateDocumentDto,
  ): Promise<WikiDocumentResponseDto> {
    return { document: await this.wikiService.updateDocument(user, id, body) };
  }

  @Delete("documents/:id")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiOkResponse({ type: DeleteDocumentResponseDto })
  @ApiErrorResponses(403, 404)
  async deleteDocument(@CurrentUser() user: AuthUser, @Param("id") id: string): Promise<DeleteDocumentResponseDto> {
    const document = await this.wikiService.deleteDocument(user, id);
    return {
      deletedDocumentId: document.id,
      trashedDocumentId: document.id,
      ...this.wikiService.getWorkspace(user),
    };
  }

  @Get("documents/:id/content")
  @ApiFileResponse("application/octet-stream", "The document shown inline; the Content-Type is the document's own MIME type.")
  @ApiErrorResponses(404)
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
  @ApiFileResponse("application/octet-stream", "The document as an attachment; the Content-Type is the document's own MIME type.")
  @ApiErrorResponses(404)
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
