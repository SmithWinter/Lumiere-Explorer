import { open } from "node:fs/promises";

export async function isGzipArchive(archivePath: string) {
  const handle = await open(archivePath, "r");
  try {
    const marker = Buffer.alloc(2);
    const result = await handle.read(marker, 0, marker.length, 0);
    return result.bytesRead === 2 && marker[0] === 0x1f && marker[1] === 0x8b;
  } finally {
    await handle.close();
  }
}
