import type { FolderUploadService } from "../folder-upload.service";
import { FOLDER_UPLOAD_JOB_RETENTION_MS } from "../folder-upload.shared";

export function pruneJobs(this: FolderUploadService) {
  const now = Date.now();
  for (const [jobId, job] of this.jobs) {
    const expiry = Date.parse(job.expiresAt);
    if (!job.expired && expiry <= now) {
      job.expired = true;
      for (const item of job.items) {
        if (item.status === "queued" || item.status === "uploading" || item.status === "validating") {
          item.status = "failed";
          item.error = "Upload folder đã hết thời gian chờ.";
        }
      }
    }
    if (expiry + FOLDER_UPLOAD_JOB_RETENTION_MS <= now) {
      this.jobs.delete(jobId);
    }
  }
}
