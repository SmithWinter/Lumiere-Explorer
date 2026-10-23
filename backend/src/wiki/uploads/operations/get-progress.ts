import type { AuthUser } from "../../../common/types";
import type { FolderUploadService } from "../folder-upload.service";

export function getProgress(this: FolderUploadService, user: AuthUser, jobId: string) {
  this.pruneJobs();
  return this.getProgressForJob(this.requireJob(user, jobId));
}
