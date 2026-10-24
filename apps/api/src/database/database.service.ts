import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { wikiSchema, users, flows, categories, documents, contentVersions } from "./schema";
import { randomUUID } from "node:crypto";
import type { WorkspaceBackupSnapshot, WorkspaceBackupVersion } from "./backup/shared/backup-types";
import { parseFileNames, parseJsonRecord } from "./database.service-shared";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { wikiDataDirectory } from "../common/storage-path";
import { appConfig } from "../config/app-config";
import { eq } from "drizzle-orm";
import { DatabaseMigrations } from "./database-migrations";

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  database?: Database.Database;
  ormDatabase?: BetterSQLite3Database<typeof wikiSchema>;
  searchFtsAvailable: boolean = false;
  get db(): Database.Database {
    if (!this.database) {
      throw new Error("Cơ sở dữ liệu chưa được khởi tạo.");
    }
    return this.database;
  }
  get orm(): BetterSQLite3Database<typeof wikiSchema> {
    if (!this.ormDatabase) {
      throw new Error("ORM cơ sở dữ liệu chưa được khởi tạo.");
    }
    return this.ormDatabase;
  }
  get isSearchFtsAvailable() {
    return this.searchFtsAvailable;
  }

  onModuleInit() {
    const dataDirectory = wikiDataDirectory();
    mkdirSync(dataDirectory, { recursive: true });
    mkdirSync(path.join(dataDirectory, "flows"), { recursive: true });
    mkdirSync(path.join(dataDirectory, "documents"), { recursive: true });
    const databasePath = path.join(dataDirectory, "lumiere-explorer.sqlite");
    this.database = new Database(databasePath);
    this.database.pragma("journal_mode = WAL");
    this.database.pragma("foreign_keys = ON");
    const migrations = new DatabaseMigrations(this.database);
    migrations.run();
    this.searchFtsAvailable = migrations.searchFtsAvailable;
    this.ormDatabase = drizzle({ client: this.database, schema: wikiSchema });
    this.ensureConfiguredAdmins();
  }

  getWorkspaceBackupSnapshot(): WorkspaceBackupSnapshot {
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

  replaceWorkspace(snapshot: WorkspaceBackupSnapshot, attributionUserId: string) {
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

  workspaceMatchesSnapshot(snapshot: WorkspaceBackupSnapshot) {
    const current = this.getWorkspaceBackupSnapshot();
    const normalizeActive = (value: WorkspaceBackupSnapshot) => JSON.stringify({
      categories: value.categories.map(({ id, parentId, slug, trashedAt }) => ({ id, parentId, slug, trashedAt: trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
      flows: value.flows.map(({ id, categoryId, storageKey, trashedAt }) => ({ id, categoryId, storageKey, trashedAt: trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
      documents: (value.documents ?? []).map(({ id, categoryId, storageKey, trashedAt }) => ({ id, categoryId, storageKey, trashedAt: trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    });
    if (normalizeActive(current) !== normalizeActive(snapshot)) {
      return false;
    }
    if (snapshot.versions === undefined) {
      return true;
    }
    return JSON.stringify(current.versions?.map(({ id, entityKind, entityId, versionNumber, storageKey }) => ({ id, entityKind, entityId, versionNumber, storageKey })).sort((left, right) => left.id.localeCompare(right.id)))
      === JSON.stringify(snapshot.versions.map(({ id, entityKind, entityId, versionNumber, storageKey }) => ({ id, entityKind, entityId, versionNumber, storageKey })).sort((left, right) => left.id.localeCompare(right.id)));
  }

  onModuleDestroy() {
    this.database?.close();
  }

  private ensureConfiguredAdmins() {
    const emails = appConfig().adminEmails
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
    if (emails.length === 0) {
      return;
    }

    const now = new Date().toISOString();
    this.orm.transaction((tx) => {
      for (const email of emails) {
        tx.insert(users).values({
          id: randomUUID(),
          email,
          role: "admin",
          isActive: true,
          createdAt: now,
          lastLoginAt: "",
        }).onConflictDoUpdate({
          target: users.email,
          set: { role: "admin", isActive: true, deletedAt: null },
        }).run();
      }
    });
  }
}
