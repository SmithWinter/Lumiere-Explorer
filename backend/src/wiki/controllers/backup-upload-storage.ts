import { diskStorage } from "multer";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { wikiDataDirectory } from "../../common/storage-path";

export const backupStorage = diskStorage({
  destination: (_request, _file, callback) => {
    const directory = path.join(wikiDataDirectory(), ".backup-imports");
    void mkdir(directory, { recursive: true })
      .then(() => callback(null, directory))
      .catch((error: unknown) => callback(error instanceof Error ? error : new Error("Không thể tạo thư mục tải lên bản sao lưu."), directory));
  },
  filename: (_request, _file, callback) => {
    callback(null, `backup-${randomUUID()}.upload`);
  },
});
