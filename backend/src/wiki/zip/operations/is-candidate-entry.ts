import path from "node:path";
import type { ZipService } from "../zip.service";
import { ZipEntry } from "../zip.shared";

export function isCandidateEntry(this: ZipService, entry: ZipEntry) {
  return path.posix.basename(entry.name).toLowerCase() === "candidate.json";
}
