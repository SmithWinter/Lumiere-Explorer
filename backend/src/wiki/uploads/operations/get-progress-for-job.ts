import type { FolderUploadService } from "../folder-upload.service";
import { FolderUploadJobStatus, FolderUploadProgress, FolderUploadJob } from "../folder-upload.shared";

export function getProgressForJob(this: FolderUploadService, job: FolderUploadJob): FolderUploadProgress {
  const counts = {
    total: job.items.length,
    eligible: job.items.filter((item) => item.eligible).length,
    queued: job.items.filter((item) => item.status === "queued").length,
    uploading: job.items.filter((item) => item.status === "uploading").length,
    validating: job.items.filter((item) => item.status === "validating").length,
    stored: job.items.filter((item) => item.status === "stored").length,
    skipped: job.items.filter((item) => item.status === "skipped").length,
    failed: job.items.filter((item) => item.status === "failed").length,
  };
  const active = counts.queued + counts.uploading + counts.validating;
  const status: FolderUploadJobStatus = job.expired
    ? "expired"
    : active > 0
      ? counts.stored > 0 || counts.failed > 0 ? "uploading" : "queued"
      : counts.failed > 0 && counts.stored === 0 && counts.eligible > 0
        ? "failed"
        : counts.failed > 0 || counts.skipped > 0
          ? "completed_with_errors"
          : "completed";

  return {
    jobId: job.id,
    status,
    createdAt: job.createdAt,
    expiresAt: job.expiresAt,
    bytesTotal: job.items.filter((item) => item.eligible).reduce((total, item) => total + item.sizeBytes, 0),
    bytesUploaded: job.items.reduce((total, item) => total + item.uploadedBytes, 0),
    counts,
    items: job.items.map(({ eligible: _eligible, ...item }) => ({ ...item })),
  };
}
