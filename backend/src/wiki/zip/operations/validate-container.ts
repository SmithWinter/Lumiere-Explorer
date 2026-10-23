import { BadRequestException, PayloadTooLargeException } from "@nestjs/common";
import { MAX_WIKI_UPLOAD_BYTES } from "../../uploads/upload-limits";
import type { ZipService } from "../zip.service";
import { OpenArchive } from "../zip.shared";

export async function validateContainer(this: ZipService, archive: OpenArchive) {
  if (archive.size === 0 || archive.size > MAX_WIKI_UPLOAD_BYTES) {
    throw new PayloadTooLargeException("Tệp .archify phải lớn hơn 0 và không vượt quá 512 MB.");
  }
  if (archive.size < 22 || !this.isZipArchive(await this.readRange(archive, 0, 4))) {
    throw new BadRequestException("Tệp tải lên không phải ZIP hợp lệ.");
  }
}
