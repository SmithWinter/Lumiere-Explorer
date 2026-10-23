import path from "node:path";
import type { ZipService } from "../zip.service";

export function findEntrypoint(this: ZipService, fileNames: string[]) {
  const htmlFiles = fileNames.filter((fileName) => fileName.toLowerCase().endsWith(".html"));
  return htmlFiles.find((fileName) => path.posix.basename(fileName).toLowerCase() === "index.html")
    ?? htmlFiles.find((fileName) => !fileName.includes("/"))
    ?? htmlFiles[0]
    ?? null;
}
