import { PayloadTooLargeException } from "@nestjs/common";
import type { ZipService } from "../zip.service";
import { MAX_CANDIDATE_BYTES, ZipEntry } from "../zip.shared";

export function candidateCaptureBytes(this: ZipService, entry: ZipEntry) {
  if (entry.uncompressedSize > MAX_CANDIDATE_BYTES) {
    throw new PayloadTooLargeException("candidate.json của Archify không được vượt quá 5 MB.");
  }
  return entry.uncompressedSize;
}
