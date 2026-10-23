import { BadRequestException, Body, Controller, Get, Param, Post, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";

import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { StagedUploadCleanupInterceptor, stagedUploadStorage } from "../../common/staged-upload";
import { CreateFolderUploadJobDto } from "./folder-upload.dto";
import { FolderUploadService } from "./folder-upload.service";
import { MAX_WIKI_UPLOAD_BYTES } from "./upload-limits";

@Controller("wiki/folder-upload-jobs")
@UseGuards(AuthGuard, AdminGuard)
export class FolderUploadController {
  constructor(private readonly folderUploadService: FolderUploadService) {}

  @Post()
  createJob(@CurrentUser() user: AuthUser, @Body() body: CreateFolderUploadJobDto) {
    return { progress: this.folderUploadService.createJob(user, body) };
  }

  @Post(":jobId/items/:itemId")
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async uploadItem(
    @CurrentUser() user: AuthUser,
    @Param("jobId") jobId: string,
    @Param("itemId") itemId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException("Vui lòng chọn File trong Folder.");
    }
    return { progress: await this.folderUploadService.uploadItem(user, jobId, itemId, file) };
  }

  @Get(":jobId/progress")
  getProgress(@CurrentUser() user: AuthUser, @Param("jobId") jobId: string) {
    return { progress: this.folderUploadService.getProgress(user, jobId) };
  }
}
