import { BadRequestException } from "@nestjs/common";
import { open, type FileHandle } from "node:fs/promises";
import type { ZipService } from "../zip.service";
import { OpenArchive } from "../zip.shared";

export async function withArchive<T>(this: ZipService, archivePath: string, action: (archive: OpenArchive) => Promise<T>) {
  let handle: FileHandle;
  try {
    handle = await open(archivePath, "r");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new BadRequestException("Tệp tải lên không phải ZIP hợp lệ.");
    }
    throw error;
  }
  try {
    const { size } = await handle.stat();
    return await action({ path: archivePath, handle, size });
  } finally {
    await handle.close();
  }
}
