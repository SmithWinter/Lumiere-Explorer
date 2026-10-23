import { categories, contentVersions, documents, flows } from "../schema";
import type { WorkspaceBackupSnapshot, WorkspaceBackupVersion } from "../backup/shared/backup-types";
import type { DatabaseService } from "../database.service";
import { parseFileNames, parseJsonRecord } from "../database.service-shared";

export function getWorkspaceBackupSnapshot(this: DatabaseService): WorkspaceBackupSnapshot {
  const categoryRows = this.orm.select().from(categories).all();
  const flowRows = this.orm.select().from(flows).all();
  const documentRows = this.orm.select().from(documents).all();
  const versionRows = this.orm.select().from(contentVersions).all();

  return {
    categories: categoryRows.map((category) => ({
      id: category.id,
      label: category.label,
      parentId: category.parentId,
      slug: category.slug,
      createdAt: category.createdAt,
      trashedAt: category.trashedAt ?? null,
    })),
    flows: flowRows.map((flow) => ({
      id: flow.id,
      title: flow.title,
      categoryId: flow.categoryId,
      originalFileName: flow.originalFileName,
      storageKey: flow.storageKey,
      sizeBytes: flow.sizeBytes,
      fileNames: parseFileNames(flow.fileNamesJson),
      extractionStatus: flow.extractionStatus,
      extractedBytes: flow.extractedBytes,
      entrypointFile: flow.entrypointFile,
      extractedAt: flow.extractedAt,
      uploadedAt: flow.uploadedAt,
      trashedAt: flow.trashedAt ?? null,
    })),
    documents: documentRows.map((document) => ({
      id: document.id,
      title: document.title,
      categoryId: document.categoryId,
      originalFileName: document.originalFileName,
      storageKey: document.storageKey,
      documentType: document.documentType,
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      createdAt: document.createdAt,
      updatedAt: document.updatedAt,
      trashedAt: document.trashedAt ?? null,
    })),
    versions: versionRows.map((version) => ({
      id: version.id,
      entityKind: version.entityKind,
      entityId: version.entityId,
      versionNumber: version.versionNumber,
      operation: version.operation,
      storageKey: version.storageKey,
      originalFileName: version.originalFileName,
      documentType: version.documentType === "markdown" || version.documentType === "pdf" || version.documentType === "image" ? version.documentType : null,
      mimeType: version.mimeType,
      sizeBytes: version.sizeBytes,
      metadata: parseJsonRecord(version.metadataJson),
      createdAt: version.createdAt,
      source: version.source,
    } satisfies WorkspaceBackupVersion)),
  };
}
