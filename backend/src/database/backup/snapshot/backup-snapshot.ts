import { documentFileDefinitionForStorageKey } from "../../../common/document-file";
import { BackupContractException } from "../shared/backup-errors";
import type {
  WorkspaceBackupCategory,
  WorkspaceBackupDocument,
  WorkspaceBackupFlow,
  WorkspaceBackupSnapshot,
  WorkspaceBackupVersion,
} from "../shared/backup-types";

export const WORKSPACE_BACKUP_FORMAT = "lumiere-explorer-workspace-backup";
export const WORKSPACE_BACKUP_VERSION = 1;

export type WorkspaceBackupManifest = {
  format: typeof WORKSPACE_BACKUP_FORMAT;
  version: typeof WORKSPACE_BACKUP_VERSION;
  createdAt: string;
  encrypted: boolean;
  /** Kept optional so v1 archives from the removed scoped flow remain readable. */
  rootSelected?: boolean;
  workspaceFile: "workspace.json";
  counts: {
    categories: number;
    flows: number;
    documents?: number;
  };
  files: Array<{
    path: string;
    sizeBytes: number;
    sha256: string;
  }>;
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function stableSnapshot(snapshot: WorkspaceBackupSnapshot) {
  return JSON.stringify({
    categories: snapshot.categories.map((category) => ({ ...category, trashedAt: category.trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    flows: snapshot.flows.map((flow) => ({ ...flow, trashedAt: flow.trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    documents: snapshot.documents.map((document) => ({ ...document, trashedAt: document.trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    versions: snapshot.versions?.map(({ id, entityKind, entityId, versionNumber, storageKey }) => ({ id, entityKind, entityId, versionNumber, storageKey })).sort((left, right) => left.id.localeCompare(right.id)),
  });
}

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

export function isWorkspaceBackupManifest(value: unknown): value is WorkspaceBackupManifest {
  if (!isRecord(value)
    || value.format !== WORKSPACE_BACKUP_FORMAT
    || value.version !== WORKSPACE_BACKUP_VERSION
    || typeof value.createdAt !== "string"
    || typeof value.encrypted !== "boolean"
    || ("rootSelected" in value && typeof value.rootSelected !== "boolean")
    || value.workspaceFile !== "workspace.json"
    || !isRecord(value.counts)
    || !Number.isSafeInteger(value.counts.categories)
    || !Number.isSafeInteger(value.counts.flows)
    || (value.counts.documents !== undefined && !Number.isSafeInteger(value.counts.documents))
    || !Array.isArray(value.files)) {
    return false;
  }
  return value.files.every((file) => {
    if (!isRecord(file)) {
      return false;
    }
    const sizeBytes = file.sizeBytes;
    return typeof file.path === "string"
      && typeof sizeBytes === "number"
      && Number.isSafeInteger(sizeBytes)
      && sizeBytes >= 0
      && typeof file.sha256 === "string";
  });
}

function validateWorkspaceGraph(
  categories: WorkspaceBackupCategory[],
  flows: WorkspaceBackupFlow[],
  documents: WorkspaceBackupDocument[],
) {
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  if (categoryById.size !== categories.length || categories.some((category) => !category.id.trim())) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây Folder chứa ID trùng lặp hoặc rỗng.");
  }

  for (const category of categories) {
    if (category.parentId && !categoryById.has(category.parentId)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây Folder chứa Folder cha không tồn tại.");
    }

    const visited = new Set<string>();
    let current: WorkspaceBackupCategory | undefined = category;
    while (current?.parentId) {
      if (visited.has(current.id)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây Folder chứa vòng lặp không hợp lệ.");
      }
      visited.add(current.id);
      current = categoryById.get(current.parentId);
    }
  }

  const flowById = new Map(flows.map((flow) => [flow.id, flow]));
  if (flowById.size !== flows.length || flows.some((flow) => !flow.id.trim())) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây File Archify chứa ID trùng lặp hoặc rỗng.");
  }
  for (const flow of flows) {
    if (flow.categoryId && !categoryById.has(flow.categoryId)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "File Archify đang trỏ tới Folder không tồn tại.");
    }
  }

  const documentById = new Map(documents.map((document) => [document.id, document]));
  if (documentById.size !== documents.length || documents.some((document) => !document.id.trim())) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây File chứa ID trùng lặp hoặc rỗng.");
  }
  for (const document of documents) {
    if (document.categoryId && !categoryById.has(document.categoryId)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "File đang trỏ tới Folder không tồn tại.");
    }
  }
}

export function pathsHasPrefix(paths: Set<string>, prefix: string) {
  return [...paths].some((value) => value.startsWith(prefix));
}
