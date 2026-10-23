import { BadRequestException, PayloadTooLargeException } from "@nestjs/common";
import type { ZipService } from "../zip.service";
import { MAX_EXTRACTED_BYTES, ARCHIFY_HTML_SNIFF_BYTES, ZipArchiveInspection, ZipPreviewResult, CapturedPayload } from "../zip.shared";

export async function preview(this: ZipService, archivePath: string, inspection?: ZipArchiveInspection): Promise<ZipPreviewResult> {
  return this.withArchive(archivePath, async (archive) => {
    const checked = inspection ?? await this.inspectArchive(archive);
    let extractedBytes = 0;
    let candidatePayload: CapturedPayload | null = null;
    const htmlPayloads: CapturedPayload[] = [];

    for (const entry of checked.entries) {
      const isCandidate = this.isCandidateEntry(entry);
      if (isCandidate && candidatePayload) {
        throw new BadRequestException("ZIP Archify chỉ được chứa một candidate.json.");
      }
      const isHtml = this.isHtmlEntry(entry);
      const head = await this.streamEntry(archive, entry, {
        captureBytes: isCandidate ? this.candidateCaptureBytes(entry) : isHtml ? ARCHIFY_HTML_SNIFF_BYTES : 0,
      });
      extractedBytes += entry.uncompressedSize;
      if (extractedBytes > MAX_EXTRACTED_BYTES) {
        throw new PayloadTooLargeException("Tổng dung lượng sau khi giải nén không được vượt quá 200 MB.");
      }
      if (isCandidate) {
        candidatePayload = { name: entry.name, payload: head };
      }
      if (isHtml) {
        htmlPayloads.push({ name: entry.name, payload: head });
      }
    }

    const archify = this.validateArchify(candidatePayload, htmlPayloads);
    const htmlEntry = checked.entries.find(({ name }) => name === archify.htmlFile);
    if (!htmlEntry) {
      throw new BadRequestException("Không tìm thấy tệp HTML xem trước trong gói Archify.");
    }
    const previewHtml = await this.streamEntry(archive, htmlEntry, { captureBytes: htmlEntry.uncompressedSize });

    return {
      fileNames: checked.fileNames,
      extractedBytes,
      entrypointFile: archify.htmlFile,
      archify,
      previewHtml: previewHtml.toString("utf8"),
    };
  });
}
