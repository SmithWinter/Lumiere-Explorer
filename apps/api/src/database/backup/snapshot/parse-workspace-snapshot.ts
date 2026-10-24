import { documentFileDefinitionForStorageKey } from "../../../common/document-file";
import { BackupContractException } from "../shared/backup-errors";
import type {
  WorkspaceBackupFlow,
  WorkspaceBackupSnapshot,
  WorkspaceBackupVersion,
} from "../shared/backup-types";
import { isRecord } from "./is-record";
import { validateWorkspaceGraph } from "./validate-workspace-graph";

export function parseWorkspaceSnapshot(value: unknown): WorkspaceBackupSnapshot {
  if (!isRecord(value)
    || !Array.isArray(value.categories)
    || !Array.isArray(value.flows)
    || ("documents" in value && !Array.isArray(value.documents))
    || "users" in value
    || "sessions" in value
    || "otpChallenges" in value
    || "otp_challenges" in value) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json không chứa workspace snapshot hợp lệ.");
  }

  const categoriesValue = value.categories;
  const flowsValue = value.flows;
  const documentsValue = "documents" in value ? value.documents as unknown[] : [];
  const categoriesSnapshot = categoriesValue.map((item) => {
    if (!isRecord(item)
      || typeof item.id !== "string"
      || typeof item.label !== "string"
      || (item.parentId !== null && typeof item.parentId !== "string")
      || typeof item.slug !== "string"
      || typeof item.createdAt !== "string"
      || ("trashedAt" in item && item.trashedAt !== null && typeof item.trashedAt !== "string")
      || "createdBy" in item) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có Folder không hợp lệ.");
    }
    return {
      id: item.id,
      label: item.label,
      parentId: item.parentId,
      slug: item.slug,
      createdAt: item.createdAt,
      trashedAt: "trashedAt" in item ? item.trashedAt as string | null : null,
    };
  });
  const flowsSnapshot: WorkspaceBackupFlow[] = flowsValue.map((item) => {
    const sizeBytes = isRecord(item) ? item.sizeBytes : undefined;
    const extractedBytes = isRecord(item) ? item.extractedBytes : undefined;
    if (!isRecord(item)
      || typeof item.id !== "string"
      || typeof item.title !== "string"
      || (item.categoryId !== null && typeof item.categoryId !== "string")
      || typeof item.originalFileName !== "string"
      || typeof item.storageKey !== "string"
      || typeof sizeBytes !== "number"
      || !Number.isSafeInteger(sizeBytes)
      || sizeBytes < 0
      || !Array.isArray(item.fileNames)
      || !item.fileNames.every((fileName) => typeof fileName === "string")
      || !["pending", "ready", "failed"].includes(String(item.extractionStatus))
      || typeof extractedBytes !== "number"
      || !Number.isSafeInteger(extractedBytes)
      || extractedBytes < 0
      || (item.entrypointFile !== null && typeof item.entrypointFile !== "string")
      || (item.extractedAt !== null && typeof item.extractedAt !== "string")
      || typeof item.uploadedAt !== "string"
      || ("trashedAt" in item && item.trashedAt !== null && typeof item.trashedAt !== "string")
      || "uploadedBy" in item) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có File Archify không hợp lệ.");
    }
    return {
      id: item.id,
      title: item.title,
      categoryId: item.categoryId,
      originalFileName: item.originalFileName,
      storageKey: item.storageKey,
      sizeBytes,
      fileNames: [...item.fileNames],
      extractionStatus: item.extractionStatus as WorkspaceBackupFlow["extractionStatus"],
      extractedBytes,
      entrypointFile: item.entrypointFile,
      extractedAt: item.extractedAt,
      uploadedAt: item.uploadedAt,
      trashedAt: "trashedAt" in item ? item.trashedAt as string | null : null,
    };
  });
  const documentsSnapshot = documentsValue.map((item) => {
    const sizeBytes = isRecord(item) ? item.sizeBytes : undefined;
    const documentType = isRecord(item) ? item.documentType : undefined;
    const mimeType = isRecord(item) ? item.mimeType : undefined;
    const storageKey = isRecord(item) ? item.storageKey : undefined;
    const expectedMimeType = typeof storageKey === "string"
      && (documentType === "pdf" || documentType === "markdown" || documentType === "image")
      ? documentFileDefinitionForStorageKey(storageKey, documentType)?.mimeType ?? null
      : null;
    const validatedMimeType = typeof mimeType === "string"
      && expectedMimeType !== null
      && (mimeType === expectedMimeType || (documentType === "markdown" && mimeType === "text/markdown"))
      ? mimeType
      : null;
    if (!isRecord(item)
      || typeof item.id !== "string"
      || typeof item.title !== "string"
      || (item.categoryId !== null && typeof item.categoryId !== "string")
      || typeof item.originalFileName !== "string"
      || typeof item.storageKey !== "string"
      || (documentType !== "markdown" && documentType !== "pdf" && documentType !== "image")
      || typeof sizeBytes !== "number"
      || !Number.isSafeInteger(sizeBytes)
      || sizeBytes < 0
      || typeof item.createdAt !== "string"
      || typeof item.updatedAt !== "string"
      || ("trashedAt" in item && item.trashedAt !== null && typeof item.trashedAt !== "string")
      || "createdBy" in item) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có File không hợp lệ.");
    }
    if (validatedMimeType === null) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có MIME File không khớp loại tệp.");
    }
    return {
      id: item.id,
      title: item.title,
      categoryId: item.categoryId,
      originalFileName: item.originalFileName,
      storageKey: item.storageKey,
      documentType: item.documentType as "markdown" | "pdf" | "image",
      mimeType: validatedMimeType,
      sizeBytes,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      trashedAt: "trashedAt" in item ? item.trashedAt as string | null : null,
    };
  });

  const versionsValue = "versions" in value ? value.versions : undefined;
  if (versionsValue !== undefined && !Array.isArray(versionsValue)) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có lịch sử phiên bản không hợp lệ.");
  }
  const versionsSnapshot = versionsValue?.map((item) => {
    if (!isRecord(item)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có phiên bản nội dung không hợp lệ.");
    }
    const entityKind = item.entityKind;
    const versionNumber = item.versionNumber;
    const operation = item.operation;
    const documentType = item.documentType;
    const sizeBytes = item.sizeBytes;
    const source = item.source;
    const versionDocumentDefinition = entityKind === "document"
      && (documentType === "markdown" || documentType === "pdf" || documentType === "image")
      && typeof item.storageKey === "string"
      ? documentFileDefinitionForStorageKey(item.storageKey, documentType)
      : null;
    if (typeof item.id !== "string"
      || (entityKind !== "flow" && entityKind !== "document")
      || typeof item.entityId !== "string"
      || typeof versionNumber !== "number"
      || !Number.isSafeInteger(versionNumber)
      || versionNumber < 1
      || !["created", "updated", "restored", "legacy"].includes(String(operation))
      || typeof item.storageKey !== "string"
      || typeof item.originalFileName !== "string"
      || (documentType !== null && documentType !== "markdown" && documentType !== "pdf" && documentType !== "image")
      || (entityKind === "flow" && documentType !== null)
      || (entityKind === "document" && versionDocumentDefinition === null)
      || typeof item.mimeType !== "string"
      || (entityKind === "document" && item.mimeType !== versionDocumentDefinition?.mimeType && !(documentType === "markdown" && item.mimeType === "text/markdown"))
      || typeof sizeBytes !== "number"
      || !Number.isSafeInteger(sizeBytes)
      || sizeBytes < 0
      || !isRecord(item.metadata)
      || typeof item.createdAt !== "string"
      || !["mutation", "restore", "legacy"].includes(String(source))) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có phiên bản nội dung không hợp lệ.");
    }
    return {
      id: item.id,
      entityKind: entityKind as WorkspaceBackupVersion["entityKind"],
      entityId: item.entityId,
      versionNumber,
      operation: operation as WorkspaceBackupVersion["operation"],
      storageKey: item.storageKey,
      originalFileName: item.originalFileName,
      documentType: documentType as WorkspaceBackupVersion["documentType"],
      mimeType: item.mimeType,
      sizeBytes,
      metadata: item.metadata,
      createdAt: item.createdAt,
      source: source as WorkspaceBackupVersion["source"],
    };
  });
  if (versionsSnapshot) {
    const versionIds = new Set<string>();
    const versionNumbers = new Set<string>();
    const flowIds = new Set(flowsSnapshot.map((flow) => flow.id));
    const documentIds = new Set(documentsSnapshot.map((document) => document.id));
    for (const version of versionsSnapshot) {
      if (versionIds.has(version.id)
        || !((version.entityKind === "flow" && flowIds.has(version.entityId))
          || (version.entityKind === "document" && documentIds.has(version.entityId)))) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có lịch sử phiên bản trùng hoặc không thuộc workspace.");
      }
      const key = `${version.entityKind}:${version.entityId}:${version.versionNumber}`;
      if (versionNumbers.has(key)) {
        throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có số phiên bản trùng.");
      }
      versionIds.add(version.id);
      versionNumbers.add(key);
    }
  }

  validateWorkspaceGraph(categoriesSnapshot, flowsSnapshot, documentsSnapshot);
  const slugs = new Set<string>();
  for (const category of categoriesSnapshot) {
    if (!category.slug || slugs.has(category.slug)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "workspace.json có slug Folder trùng lặp.");
    }
    slugs.add(category.slug);
  }
  return {
    categories: categoriesSnapshot,
    flows: flowsSnapshot,
    documents: documentsSnapshot,
    ...(versionsSnapshot ? { versions: versionsSnapshot } : {}),
  };
}
