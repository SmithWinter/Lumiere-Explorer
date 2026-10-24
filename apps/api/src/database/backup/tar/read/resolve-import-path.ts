import { BadRequestException } from "@nestjs/common";
import path from "node:path";

export function resolveImportPath(destinationDirectory: string, archivePath: string) {
  const isTransientStoragePath = archivePath === "storage/.backup-imports"
    || archivePath.startsWith("storage/.backup-imports/");
  if (isTransientStoragePath
    || (archivePath !== "manifest.json"
      && archivePath !== "workspace.json"
      && !archivePath.startsWith("storage/"))) {
    throw new BadRequestException(`Bản sao lưu chứa tệp ngoài phạm vi cho phép: ${archivePath}.`);
  }
  const outputPath = path.resolve(destinationDirectory, ...archivePath.split("/"));
  if (!outputPath.startsWith(`${path.resolve(destinationDirectory)}${path.sep}`)) {
    throw new BadRequestException("Bản sao lưu chứa đường dẫn tệp không an toàn.");
  }
  return outputPath;
}
