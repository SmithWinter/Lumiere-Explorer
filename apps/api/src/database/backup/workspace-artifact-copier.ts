import { ConflictException } from "@nestjs/common";
import { VersionService } from "../../wiki/versions/version.service";
import path from "node:path";
import { wikiDataDirectory } from "../../common/storage-path";
import type { WorkspaceBackupSnapshot } from "./shared/backup-types";
import { copyWorkspaceDirectory, copyWorkspaceFile, validateDocumentStorageKey, validateStorageKey, type WorkspaceBackupFile } from "./payload/backup-payload-files";

export class WorkspaceArtifactCopier {
  constructor(
    private readonly versionService: VersionService,
  ) {}

  async copyWorkspaceFlowArtifacts(snapshot: WorkspaceBackupSnapshot, flowStorageDirectory: string) {
    const sourceFlowDirectory = path.join(wikiDataDirectory(), "flows");
    const files: WorkspaceBackupFile[] = [];
    for (const flow of snapshot.flows) {
      const storageKey = validateStorageKey(flow.storageKey);
      const sourceArchivePath = path.join(sourceFlowDirectory, storageKey);
      const targetArchivePath = path.join(flowStorageDirectory, storageKey);
      files.push(await copyWorkspaceFile(
        sourceArchivePath,
        targetArchivePath,
        path.posix.join("storage", "flows", storageKey),
        flow.sizeBytes,
      ));

      if (flow.extractionStatus !== "ready") {
        continue;
      }
      const sourceExtractedPath = path.join(sourceFlowDirectory, flow.id);
      const targetExtractedPath = path.join(flowStorageDirectory, flow.id);
      const extractedFiles = await copyWorkspaceDirectory(
        sourceExtractedPath,
        targetExtractedPath,
        path.posix.join("storage", "flows", flow.id),
      );
      if (extractedFiles.length === 0) {
        throw new ConflictException(`Không thể sao lưu Folder đã giải nén của File Archify ${flow.id}.`);
      }
      files.push(...extractedFiles);
    }
    return files;
  }

  async copyWorkspaceDocumentArtifacts(snapshot: WorkspaceBackupSnapshot, documentStorageDirectory: string) {
    const sourceDocumentDirectory = path.join(wikiDataDirectory(), "documents");
    const files: WorkspaceBackupFile[] = [];
    for (const document of snapshot.documents) {
      const storageKey = validateDocumentStorageKey(document.storageKey, document.documentType);
      files.push(await copyWorkspaceFile(
        path.join(sourceDocumentDirectory, storageKey),
        path.join(documentStorageDirectory, storageKey),
        path.posix.join("storage", "documents", storageKey),
        document.sizeBytes,
      ));
    }
    return files;
  }

  async copyWorkspaceVersionArtifacts(
    snapshot: WorkspaceBackupSnapshot,
    flowStorageDirectory: string,
    documentStorageDirectory: string,
  ) {
    const files: WorkspaceBackupFile[] = [];
    for (const version of snapshot.versions ?? []) {
      const sourcePath = this.versionService.payloadPath(version);
      const storageDirectory = version.entityKind === "flow" ? flowStorageDirectory : documentStorageDirectory;
      const storageName = version.entityKind === "flow" ? "flows" : "documents";
      const archivePath = path.posix.join("storage", storageName, ".versions", version.id, path.basename(sourcePath));
      files.push(await copyWorkspaceFile(
        sourcePath,
        path.join(storageDirectory, ".versions", version.id, path.basename(sourcePath)),
        archivePath,
        version.sizeBytes,
      ));
    }
    return files;
  }
}
