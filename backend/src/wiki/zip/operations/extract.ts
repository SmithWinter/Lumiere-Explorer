import { BadRequestException, PayloadTooLargeException } from "@nestjs/common";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { ZipService } from "../zip.service";
import { MAX_EXTRACTED_BYTES, ARCHIFY_HTML_SNIFF_BYTES, ZipArchiveInspection, ZipExtractionResult, CapturedPayload } from "../zip.shared";

export async function extract(
this: ZipService,
  archivePath: string,
  destinationDirectory: string,
  inspection?: ZipArchiveInspection,
): Promise<ZipExtractionResult> {
  return this.withArchive(archivePath, async (archive) => {
    const checked = inspection ?? await this.inspectArchive(archive);
    const destinationRoot = path.resolve(destinationDirectory);
    await mkdir(destinationRoot, { recursive: true });
    let extractedBytes = 0;
    let candidatePayload: CapturedPayload | null = null;
    const htmlPayloads: CapturedPayload[] = [];

    for (const entry of checked.entries) {
      const outputPath = path.resolve(destinationRoot, ...entry.name.split("/"));
      if (outputPath !== destinationRoot && !outputPath.startsWith(`${destinationRoot}${path.sep}`)) {
        throw new BadRequestException("ZIP chứa đường dẫn tệp không an toàn.");
      }
      const isCandidate = this.isCandidateEntry(entry);
      if (isCandidate && candidatePayload) {
        throw new BadRequestException("ZIP Archify chỉ được chứa một candidate.json.");
      }
      const isHtml = this.isHtmlEntry(entry);

      await mkdir(path.dirname(outputPath), { recursive: true });
      const head = await this.streamEntry(archive, entry, {
        destinationPath: outputPath,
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

    return {
      fileNames: checked.fileNames,
      extractedBytes,
      entrypointFile: archify.htmlFile,
      archify,
    };
  });
}
