import type { ZipService } from "../zip.service";
import { ZipArchiveInspection } from "../zip.shared";

export async function inspect(this: ZipService, archivePath: string): Promise<ZipArchiveInspection> {
  return this.withArchive(archivePath, (archive) => this.inspectArchive(archive));
}
