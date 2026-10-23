import type { ZipService } from "../zip.service";

export function isZlibError(this: ZipService, error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && code.startsWith("Z_");
}
