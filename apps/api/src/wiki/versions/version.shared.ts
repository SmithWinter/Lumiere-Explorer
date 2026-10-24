import { randomUUID } from "node:crypto";
import type { DocumentType } from "../../common/types";

export type VersionEntityKind = "flow" | "document";
export type VersionOperation = "created" | "updated" | "restored" | "legacy";

export type ContentVersion = {
  id: string;
  entityKind: VersionEntityKind;
  entityId: string;
  versionNumber: number;
  operation: VersionOperation;
  storageKey: string;
  originalFileName: string;
  documentType: DocumentType | null;
  mimeType: string;
  sizeBytes: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  createdBy: string;
  createdByEmail?: string;
  source: "mutation" | "restore" | "legacy";
};


export type VersionRow = {
  id: string;
  entityKind: VersionEntityKind;
  entityId: string;
  versionNumber: number;
  operation: VersionOperation;
  storageKey: string;
  originalFileName: string;
  documentType: DocumentType | null;
  mimeType: string;
  sizeBytes: number;
  metadataJson: string;
  createdAt: string;
  createdBy: string;
  createdByEmail?: string | null;
  source: "mutation" | "restore" | "legacy";
};

export function mapVersion(row: VersionRow): ContentVersion {
  let metadata: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(row.metadataJson) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      metadata = parsed as Record<string, unknown>;
    }
  } catch {
    metadata = {};
  }
  return { ...row, createdByEmail: row.createdByEmail ?? undefined, metadata };
}

export function parseFileNames(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) && parsed.every((item) => typeof item === "string") ? parsed : [];
  } catch {
    return [];
  }
}

export function cryptoRandomId() {
  return randomUUID();
}
