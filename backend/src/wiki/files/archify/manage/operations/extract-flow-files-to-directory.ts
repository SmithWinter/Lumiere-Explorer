import { rm } from "node:fs/promises";
import { type ZipArchiveInspection } from "../../../../zip/zip.service";
import { FlowExtraction } from "../../../../shared/wiki-records";
import type { ArchifyFiles } from "../archify-files";

export async function extractFlowFilesToDirectory(
this: ArchifyFiles,
  archivePath: string,
  destinationDirectory: string,
  inspection: ZipArchiveInspection,
): Promise<FlowExtraction> {
  await rm(destinationDirectory, { recursive: true, force: true });

  try {
    const extraction = await this.zipService.extract(archivePath, destinationDirectory, inspection);
    return {
      fileNames: extraction.fileNames,
      extractedBytes: extraction.extractedBytes,
      entrypointFile: extraction.entrypointFile,
      extractedAt: new Date().toISOString(),
    };
  } catch (error) {
    await rm(destinationDirectory, { recursive: true, force: true });
    throw error;
  }
}
