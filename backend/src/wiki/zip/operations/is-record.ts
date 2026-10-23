import type { ZipService } from "../zip.service";

export function isRecord(this: ZipService, value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
