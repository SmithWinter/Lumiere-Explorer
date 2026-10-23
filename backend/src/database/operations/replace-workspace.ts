import { eq } from "drizzle-orm";
import { categories, contentVersions, documents, flows, users } from "../schema";
import type { WorkspaceBackupSnapshot } from "../backup/shared/backup-types";
import type { DatabaseService } from "../database.service";

export function replaceWorkspace(this: DatabaseService, snapshot: WorkspaceBackupSnapshot, attributionUserId: string) {
  const currentUser = this.db.prepare("SELECT id FROM users WHERE id = ? LIMIT 1").get(attributionUserId) as { id?: string } | undefined;
  if (!currentUser?.id) {
    throw new Error("Không tìm thấy tài khoản quản trị đang khôi phục dữ liệu.");
  }

  const snapshotDocuments = snapshot.documents ?? [];
  this.orm.transaction((tx) => {
    tx.delete(documents).run();
    tx.delete(flows).run();
    tx.delete(categories).run();
    if (snapshot.versions !== undefined) {
      tx.delete(contentVersions).run();
    }

    const categoryRows = snapshot.categories.map((category) => ({
      id: category.id,
      label: category.label,
      parentId: null,
      slug: category.slug,
      createdAt: category.createdAt,
      createdBy: attributionUserId,
      trashedAt: category.trashedAt ?? null,
    }));
    if (categoryRows.length > 0) {
      tx.insert(categories).values(categoryRows).run();
    }

    for (const category of snapshot.categories) {
      if (!category.parentId) {
        continue;
      }
      tx.update(categories)
        .set({ parentId: category.parentId })
        .where(eq(categories.id, category.id))
        .run();
    }

    const flowRows = snapshot.flows.map((flow) => ({
      id: flow.id,
      title: flow.title,
      categoryId: flow.categoryId,
      originalFileName: flow.originalFileName,
      storageKey: flow.storageKey,
      sizeBytes: flow.sizeBytes,
      fileNamesJson: JSON.stringify(flow.fileNames),
      extractionStatus: flow.extractionStatus,
      extractedBytes: flow.extractedBytes,
      entrypointFile: flow.entrypointFile,
      extractedAt: flow.extractedAt,
      uploadedAt: flow.uploadedAt,
      uploadedBy: attributionUserId,
      trashedAt: flow.trashedAt ?? null,
    }));
    if (flowRows.length > 0) {
      tx.insert(flows).values(flowRows).run();
    }

    const documentRows = snapshotDocuments.map((document) => ({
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
      createdBy: attributionUserId,
      trashedAt: document.trashedAt ?? null,
    }));
    if (documentRows.length > 0) {
      tx.insert(documents).values(documentRows).run();
    }

    if (snapshot.versions !== undefined && snapshot.versions.length > 0) {
      tx.insert(contentVersions).values(snapshot.versions.map((version) => ({
        id: version.id,
        entityKind: version.entityKind,
        entityId: version.entityId,
        versionNumber: version.versionNumber,
        operation: version.operation,
        storageKey: version.storageKey,
        originalFileName: version.originalFileName,
        documentType: version.documentType,
        mimeType: version.mimeType,
        sizeBytes: version.sizeBytes,
        metadataJson: JSON.stringify(version.metadata),
        createdAt: version.createdAt,
        createdBy: attributionUserId,
        source: version.source,
      }))).run();
    }
  });

  return {
    users: (this.db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count,
    categories: snapshot.categories.length,
    flows: snapshot.flows.length,
    documents: snapshotDocuments.length,
  };
}
