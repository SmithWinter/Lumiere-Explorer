import { Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";

import type { AuthUser, DocumentType } from "../../common/types";
import { wikiDataDirectory } from "../../common/storage-path";
import { DatabaseService } from "../../database/database.service";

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

@Injectable()
export class VersionService {
  constructor(private readonly database: DatabaseService) {}

  async recordFlowVersion(user: AuthUser, row: {
    id: string;
    storageKey: string;
    originalFileName: string;
    sizeBytes: number;
    fileNamesJson: string;
    extractionStatus: string;
    extractedBytes: number;
    entrypointFile: string | null;
  }, operation: VersionOperation = "updated") {
    const id = await this.copyPayload("flow", row.id, row.storageKey, "archify");
    if (!id) {
      return null;
    }
    const metadata = {
      fileNames: parseFileNames(row.fileNamesJson),
      extractionStatus: row.extractionStatus,
      extractedBytes: row.extractedBytes,
      entrypointFile: row.entrypointFile,
    };
    try {
      return this.insert({
        id,
        entityKind: "flow",
        entityId: row.id,
        storageKey: row.storageKey,
        originalFileName: row.originalFileName,
        documentType: null,
        mimeType: "application/zip",
        sizeBytes: row.sizeBytes,
        metadata,
        createdBy: user.id,
        operation,
      });
    } catch (error) {
      await this.removePayload({ id, entityKind: "flow", documentType: null, storageKey: row.storageKey });
      throw error;
    }
  }

  async recordDocumentVersion(user: AuthUser, row: {
    id: string;
    storageKey: string;
    originalFileName: string;
    documentType: DocumentType;
    mimeType: string;
    sizeBytes: number;
  }, operation: VersionOperation = "updated") {
    const id = await this.copyPayload("document", row.id, row.storageKey, row.documentType);
    if (!id) {
      return null;
    }
    try {
      return this.insert({
        id,
        entityKind: "document",
        entityId: row.id,
        storageKey: row.storageKey,
        originalFileName: row.originalFileName,
        documentType: row.documentType,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        metadata: {},
        createdBy: user.id,
        operation,
      });
    } catch (error) {
      await this.removePayload({ id, entityKind: "document", documentType: row.documentType, storageKey: row.storageKey });
      throw error;
    }
  }

  list(entityKind: VersionEntityKind, entityId: string) {
    const rows = this.database.db.prepare(`
      SELECT content_versions.id AS id,
             content_versions.entity_kind AS entityKind,
             content_versions.entity_id AS entityId,
             content_versions.version_number AS versionNumber,
             content_versions.operation AS operation,
             content_versions.storage_key AS storageKey,
             content_versions.original_file_name AS originalFileName,
             content_versions.document_type AS documentType,
             content_versions.mime_type AS mimeType,
             content_versions.size_bytes AS sizeBytes,
             content_versions.metadata_json AS metadataJson,
             content_versions.created_at AS createdAt,
             content_versions.created_by AS createdBy,
             users.email AS createdByEmail,
             content_versions.source AS source
      FROM content_versions
      LEFT JOIN users ON users.id = content_versions.created_by
      WHERE content_versions.entity_kind = ? AND content_versions.entity_id = ?
      ORDER BY content_versions.version_number DESC
    `).all(entityKind, entityId) as VersionRow[];
    return rows.map(mapVersion);
  }

  async readPayload(entityKind: VersionEntityKind, entityId: string, versionId: string) {
    const row = this.database.db.prepare(`
      SELECT content_versions.id AS id,
             content_versions.entity_kind AS entityKind,
             content_versions.entity_id AS entityId,
             content_versions.version_number AS versionNumber,
             content_versions.operation AS operation,
             content_versions.storage_key AS storageKey,
             content_versions.original_file_name AS originalFileName,
             content_versions.document_type AS documentType,
             content_versions.mime_type AS mimeType,
             content_versions.size_bytes AS sizeBytes,
             content_versions.metadata_json AS metadataJson,
             content_versions.created_at AS createdAt,
             content_versions.created_by AS createdBy,
             users.email AS createdByEmail,
             content_versions.source AS source
      FROM content_versions
      LEFT JOIN users ON users.id = content_versions.created_by
      WHERE content_versions.id = ?
        AND content_versions.entity_kind = ?
        AND content_versions.entity_id = ?
      LIMIT 1
    `).get(versionId, entityKind, entityId) as VersionRow | undefined;
    if (!row) {
      throw new NotFoundException("Không tìm thấy phiên bản nội dung.");
    }
    const payloadPath = this.payloadPath(row);
    try {
      return { version: mapVersion(row), path: payloadPath, sizeBytes: (await stat(payloadPath)).size };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new NotFoundException("Không tìm thấy nội dung phiên bản.");
      }
      throw error;
    }
  }

  async discard(versionId: string) {
    const row = this.database.db.prepare(`
      SELECT id, entity_kind AS entityKind, storage_key AS storageKey, document_type AS documentType
      FROM content_versions
      WHERE id = ?
      LIMIT 1
    `).get(versionId) as Pick<ContentVersion, "id" | "entityKind" | "storageKey" | "documentType"> | undefined;
    this.database.db.prepare("DELETE FROM content_versions WHERE id = ?").run(versionId);
    if (row) {
      await this.removePayload(row);
    }
  }

  payloadPath(version: Pick<ContentVersion, "id" | "entityKind" | "documentType" | "storageKey">) {
    const extension = version.entityKind === "flow"
      ? path.extname(version.storageKey).toLocaleLowerCase("en-US") === ".zip" ? ".zip" : ".archify"
      : version.documentType === "pdf" ? ".pdf" : version.documentType === "image" ? path.extname(version.storageKey).toLocaleLowerCase("en-US") : ".md";
    const directory = version.entityKind === "flow" ? "flows" : "documents";
    return path.join(wikiDataDirectory(), directory, ".versions", version.id, `${version.id}${extension}`);
  }

  private async copyPayload(kind: VersionEntityKind, entityId: string, storageKey: string, documentType: DocumentType | "archify") {
    const sourceDirectory = kind === "flow" ? "flows" : "documents";
    const sourcePath = path.join(wikiDataDirectory(), sourceDirectory, storageKey);
    const versionId = cryptoRandomId();
    const targetDirectory = path.join(wikiDataDirectory(), sourceDirectory, ".versions", versionId);
    const extension = kind === "flow"
      ? path.extname(storageKey).toLocaleLowerCase("en-US") === ".zip" ? ".zip" : ".archify"
      : documentType === "pdf" ? ".pdf" : documentType === "image" ? path.extname(storageKey).toLocaleLowerCase("en-US") : ".md";
    try {
      await mkdir(targetDirectory, { recursive: true });
      await copyFile(sourcePath, path.join(targetDirectory, `${versionId}${extension}`));
      return versionId;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  private insert(input: {
    id: string;
    entityKind: VersionEntityKind;
    entityId: string;
    storageKey: string;
    originalFileName: string;
    documentType: DocumentType | null;
    mimeType: string;
    sizeBytes: number;
    metadata: Record<string, unknown>;
    createdBy: string;
    operation: VersionOperation;
  }) {
    const versionNumber = ((this.database.db.prepare(`
      SELECT COALESCE(MAX(version_number), 0) AS versionNumber
      FROM content_versions
      WHERE entity_kind = ? AND entity_id = ?
    `).get(input.entityKind, input.entityId) as { versionNumber: number }).versionNumber) + 1;
    const createdAt = new Date().toISOString();
    const source = input.operation === "restored" ? "restore" : "mutation";
    this.database.db.prepare(`
      INSERT INTO content_versions (
        id, entity_kind, entity_id, version_number, operation, storage_key, original_file_name,
        document_type, mime_type, size_bytes, metadata_json, created_at, created_by, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.id,
      input.entityKind,
      input.entityId,
      versionNumber,
      input.operation,
      input.storageKey,
      input.originalFileName,
      input.documentType,
      input.mimeType,
      input.sizeBytes,
      JSON.stringify(input.metadata),
      createdAt,
      input.createdBy,
      source,
    );
    return mapVersion({
      id: input.id,
      entityKind: input.entityKind,
      entityId: input.entityId,
      versionNumber,
      operation: input.operation,
      storageKey: input.storageKey,
      originalFileName: input.originalFileName,
      documentType: input.documentType,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      metadataJson: JSON.stringify(input.metadata),
      createdAt,
      createdBy: input.createdBy,
      source,
    });
  }

  private async removePayload(version: Pick<ContentVersion, "id" | "entityKind" | "documentType" | "storageKey">) {
    await rm(path.dirname(this.payloadPath(version)), { recursive: true, force: true }).catch(() => undefined);
  }
}

type VersionRow = {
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

function mapVersion(row: VersionRow): ContentVersion {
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

function parseFileNames(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) && parsed.every((item) => typeof item === "string") ? parsed : [];
  } catch {
    return [];
  }
}

function cryptoRandomId() {
  return randomUUID();
}
