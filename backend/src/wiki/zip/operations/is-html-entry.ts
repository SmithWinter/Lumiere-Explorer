import type { ZipService } from "../zip.service";
import { ZipEntry } from "../zip.shared";

export function isHtmlEntry(this: ZipService, entry: ZipEntry) {
  return entry.name.toLowerCase().endsWith(".html");
}
