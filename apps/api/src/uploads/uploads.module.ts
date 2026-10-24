import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { MultipartUploadAdmissionGuard } from "./multipart-upload-admission.guard";
import { UploadAdmissionService } from "./upload-admission.service";
import { UploadCleanupService } from "./upload-cleanup.service";
import { UploadSessionsService } from "./upload-sessions.service";
import { UploadsController } from "./uploads.controller";

@Module({
  imports: [AuthModule],
  controllers: [UploadsController],
  providers: [UploadAdmissionService, UploadSessionsService, UploadCleanupService, MultipartUploadAdmissionGuard],
  exports: [UploadAdmissionService, UploadSessionsService, MultipartUploadAdmissionGuard],
})
export class UploadsModule {}
