import { BadRequestException } from "@nestjs/common";
import path from "node:path";
import type { ZipService } from "../zip.service";
import { ArchifyValidation, CapturedPayload } from "../zip.shared";

export function validateArchify(
this: ZipService,
  candidatePayload: CapturedPayload | null,
  htmlPayloads: CapturedPayload[],
): ArchifyValidation {
  if (!candidatePayload) {
    throw new BadRequestException("ZIP không đúng định dạng Archify: thiếu candidate.json.");
  }
  if (htmlPayloads.length === 0) {
    throw new BadRequestException("ZIP không đúng định dạng Archify: thiếu tệp HTML xem trước.");
  }

  let candidate: unknown;
  try {
    candidate = JSON.parse(candidatePayload.payload.toString("utf8")) as unknown;
  } catch {
    throw new BadRequestException("ZIP không đúng định dạng Archify: candidate.json không phải JSON hợp lệ.");
  }
  if (!this.isRecord(candidate)) {
    throw new BadRequestException("ZIP không đúng định dạng Archify: candidate.json phải là đối tượng.");
  }

  const schemaVersion = candidate.schema_version;
  const diagramType = candidate.diagram_type;
  const meta = candidate.meta;
  const requiredArrays = ["lanes", "phases", "groups", "mainPath", "nodes", "edges", "cards"];
  if (schemaVersion !== 2 || diagramType !== "workflow" || !this.isRecord(meta)
    || typeof meta.title !== "string" || !meta.title.trim()
    || typeof meta.output !== "string" || !meta.output.trim()
    || requiredArrays.some((key) => !Array.isArray(candidate[key]))) {
    throw new BadRequestException("ZIP không đúng định dạng Archify: candidate.json thiếu schema File hợp lệ.");
  }

  const validHtmlPayloads = htmlPayloads.filter(({ payload }) => this.isArchifyHtml(payload));
  if (validHtmlPayloads.length === 0) {
    throw new BadRequestException("ZIP không đúng định dạng Archify: HTML không có dấu hiệu trình xem Archify.");
  }

  const output = path.posix.basename(meta.output.replaceAll("\\", "/"));
  const html = validHtmlPayloads.find((entry) => path.posix.basename(entry.name) === output);
  if (!html) {
    throw new BadRequestException("ZIP không đúng định dạng Archify: meta.output không trỏ tới HTML xem trước hợp lệ.");
  }

  return {
    candidateFile: candidatePayload.name,
    htmlFile: html.name,
    title: meta.title,
    schemaVersion,
  };
}
