import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
  displayName: text("display_name"),
  department: text("department"),
  jobTitle: text("job_title"),
  avatarData: text("avatar_data"),
  avatarMimeType: text("avatar_mime_type"),
  avatarUpdatedAt: text("avatar_updated_at"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  deletedAt: text("deleted_at"),
  createdAt: text("created_at").notNull(),
  lastLoginAt: text("last_login_at").notNull(),
});

export const otpChallenges = sqliteTable("otp_challenges", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  requestedAt: text("requested_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  used: integer("used", { mode: "boolean" }).notNull().default(false),
}, (table) => [
  index("idx_otp_challenges_email").on(table.email, table.requestedAt),
]);

export const sessions = sqliteTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
}, (table) => [
  index("idx_sessions_user_id").on(table.userId),
]);

export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  parentId: text("parent_id"),
  slug: text("slug").notNull().unique(),
  createdAt: text("created_at").notNull(),
  createdBy: text("created_by").notNull(),
  trashedAt: text("trashed_at"),
}, (table) => [
  index("idx_categories_parent_id").on(table.parentId),
]);

export const flows = sqliteTable("flows", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  categoryId: text("category_id"),
  originalFileName: text("original_file_name").notNull(),
  storageKey: text("storage_key").notNull().unique(),
  sizeBytes: integer("size_bytes").notNull(),
  fileNamesJson: text("file_names_json").notNull(),
  extractionStatus: text("extraction_status", { enum: ["pending", "ready", "failed"] }).notNull().default("pending"),
  extractedBytes: integer("extracted_bytes").notNull().default(0),
  entrypointFile: text("entrypoint_file"),
  extractedAt: text("extracted_at"),
  uploadedAt: text("uploaded_at").notNull(),
  uploadedBy: text("uploaded_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  trashedAt: text("trashed_at"),
}, (table) => [
  index("idx_flows_category_id").on(table.categoryId, table.uploadedAt),
]);

export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  categoryId: text("category_id").references(() => categories.id, { onDelete: "set null" }),
  originalFileName: text("original_file_name").notNull(),
  storageKey: text("storage_key").notNull().unique(),
  documentType: text("document_type", { enum: ["markdown", "pdf", "image"] }).notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  trashedAt: text("trashed_at"),
}, (table) => [
  index("idx_documents_category_id").on(table.categoryId, table.updatedAt),
]);

export const contentVersions = sqliteTable("content_versions", {
  id: text("id").primaryKey(),
  entityKind: text("entity_kind", { enum: ["flow", "document"] }).notNull(),
  entityId: text("entity_id").notNull(),
  versionNumber: integer("version_number").notNull(),
  operation: text("operation", { enum: ["created", "updated", "restored", "legacy"] }).notNull(),
  storageKey: text("storage_key").notNull(),
  originalFileName: text("original_file_name").notNull(),
  documentType: text("document_type"),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  metadataJson: text("metadata_json").notNull().default("{}"),
  createdAt: text("created_at").notNull(),
  createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  source: text("source", { enum: ["mutation", "restore", "legacy"] }).notNull().default("mutation"),
}, (table) => [
  uniqueIndex("uq_content_versions_entity_version").on(table.entityKind, table.entityId, table.versionNumber),
  index("idx_content_versions_entity").on(table.entityKind, table.entityId, table.versionNumber),
]);

export const auditEvents = sqliteTable("audit_events", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  action: text("action").notNull(),
  entityKind: text("entity_kind").notNull(),
  entityId: text("entity_id"),
  metadataJson: text("metadata_json").notNull().default("{}"),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("idx_audit_events_created_at").on(table.createdAt),
  index("idx_audit_events_entity").on(table.entityKind, table.entityId, table.createdAt),
  index("idx_audit_events_actor").on(table.actorId, table.createdAt),
]);

export const searchIndex = sqliteTable("wiki_search_index", {
  id: text("id").primaryKey(),
  entityKind: text("entity_kind", { enum: ["category", "flow", "document"] }).notNull(),
  entityId: text("entity_id").notNull(),
  categoryId: text("category_id"),
  title: text("title").notNull(),
  content: text("content").notNull().default(""),
  contentKey: text("content_key").notNull().default(""),
  pathText: text("path_text").notNull().default(""),
  indexStatus: text("index_status", { enum: ["pending", "ready", "metadata_only", "failed"] }).notNull().default("pending"),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("uq_wiki_search_entity").on(table.entityKind, table.entityId),
  index("idx_wiki_search_category").on(table.categoryId, table.updatedAt),
]);

export const wikiSchema = {
  users,
  otpChallenges,
  sessions,
  categories,
  flows,
  documents,
  contentVersions,
  auditEvents,
  searchIndex,
};

