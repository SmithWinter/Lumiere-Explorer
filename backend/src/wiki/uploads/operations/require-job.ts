import { NotFoundException } from "@nestjs/common";
import type { AuthUser } from "../../../common/types";
import type { FolderUploadService } from "../folder-upload.service";

export function requireJob(this: FolderUploadService, user: AuthUser, jobId: string) {
  const job = this.jobs.get(jobId);
  if (!job || job.ownerId !== user.id) {
    throw new NotFoundException("Không tìm thấy upload folder.");
  }
  return job;
}
