import type { ZipService } from "../zip.service";
import { ARCHIFY_HTML_SNIFF_BYTES } from "../zip.shared";

export function isArchifyHtml(this: ZipService, head: Buffer) {
  const source = head.subarray(0, Math.min(head.length, ARCHIFY_HTML_SNIFF_BYTES)).toString("utf8");
  return /<!doctype\s+html/i.test(source)
    && /<html\b/i.test(source)
    && /<meta\s+name=["']generator["']\s+content=["']archify\b/i.test(source)
    && /<meta\s+name=["']archify-reader-contract["']/i.test(source);
}
