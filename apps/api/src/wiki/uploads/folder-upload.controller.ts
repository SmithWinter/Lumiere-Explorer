import { Body, Controller, Get, Param, Post, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from "@nestjs/swagger";

import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { ApiErrorResponses, ApiMultipartBody, ApiSessionAuth } from "../../common/api-docs";
import { StagedUploadCleanupInterceptor, stagedUploadStorage } from "../../common/staged-upload";
import { MultipartUploadAdmissionGuard, UploadAdmission } from "../../uploads/multipart-upload-admission.guard";
import { UploadReferenceDto } from "../dto/upload-reference.dto";
import { CreateFolderUploadJobDto } from "./folder-upload.dto";
import { FolderUploadProgressResponseDto } from "./folder-upload-response.dto";
import { FolderUploadService } from "./folder-upload.service";
import { MAX_WIKI_UPLOAD_BYTES } from "./upload-limits";

@ApiTags("wiki")
@ApiSessionAuth({ admin: true })
@Controller("wiki/folder-upload-jobs")
@UseGuards(AuthGuard, AdminGuard)
export class FolderUploadController {
  constructor(private readonly folderUploadService: FolderUploadService) {}

  @Post()
  @ApiCreatedResponse({ type: FolderUploadProgressResponseDto })
  @ApiErrorResponses(400, 404)
  createJob(@CurrentUser() user: AuthUser, @Body() body: CreateFolderUploadJobDto): FolderUploadProgressResponseDto {
    return { progress: this.folderUploadService.createJob(user, body) };
  }

  @Post(":jobId/items/:itemId")
  @UseGuards(MultipartUploadAdmissionGuard)
  @UploadAdmission("document")
  @ApiMultipartBody(UploadReferenceDto, "file", { json: true })
  @ApiCreatedResponse({ type: FolderUploadProgressResponseDto })
  @ApiErrorResponses(400, 404, 409, 413, 429, 503, 507)
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async uploadItem(
    @CurrentUser() user: AuthUser,
    @Param("jobId") jobId: string,
    @Param("itemId") itemId: string,
    @Body() body: UploadReferenceDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<FolderUploadProgressResponseDto> {
    return { progress: await this.folderUploadService.uploadItem(user, jobId, itemId, file, body.uploadId) };
  }

  @Get(":jobId/progress")
  @ApiOkResponse({ type: FolderUploadProgressResponseDto })
  @ApiErrorResponses(404)
  getProgress(@CurrentUser() user: AuthUser, @Param("jobId") jobId: string): FolderUploadProgressResponseDto {
    return { progress: this.folderUploadService.getProgress(user, jobId) };
  }
}
