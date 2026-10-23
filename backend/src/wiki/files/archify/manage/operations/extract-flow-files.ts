import { rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { type ZipArchiveInspection } from "../../../../zip/zip.service";
import { FlowExtraction } from "../../../../shared/wiki-records";
import type { ArchifyFiles } from "../archify-files";

export async function extractFlowFiles(this: ArchifyFiles, flowId: string, archivePath: string, inspection: ZipArchiveInspection): Promise<FlowExtraction> {
  const targetDirectory = this.storage.extractedDirectory(flowId);
  const tempDirectory = path.join(this.storage.storageDirectory(), `.${flowId}.${randomUUID()}.extracting`);

  try {
    const extraction = await this.extractFlowFilesToDirectory(archivePath, tempDirectory, inspection);
    await this.replaceExtractedDirectory(tempDirectory, targetDirectory);
    return {
      fileNames: extraction.fileNames,
      extractedBytes: extraction.extractedBytes,
      entrypointFile: extraction.entrypointFile,
      extractedAt: new Date().toISOString(),
    };
  } catch (error) {
    await rm(tempDirectory, { recursive: true, force: true });
    throw error;
  }
}
