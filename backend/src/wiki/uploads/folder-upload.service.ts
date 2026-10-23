import { Injectable } from "@nestjs/common";
import { WikiService } from "../wiki.service";
import { FolderUploadJob } from "./folder-upload.shared";
import { createJob } from "./operations/create-job";
import { getProgress } from "./operations/get-progress";
import { uploadItem } from "./operations/upload-item";
import { requireJob } from "./operations/require-job";
import { getProgressForJob } from "./operations/get-progress-for-job";
import { pruneJobs } from "./operations/prune-jobs";

export * from "./folder-upload.shared";

@Injectable()
export class FolderUploadService {
  readonly jobs = new Map<string, FolderUploadJob>();

  constructor(readonly wikiService: WikiService) {}

  createJob = createJob;
  getProgress = getProgress;
  uploadItem = uploadItem;
  requireJob = requireJob;
  getProgressForJob = getProgressForJob;
  pruneJobs = pruneJobs;
}
