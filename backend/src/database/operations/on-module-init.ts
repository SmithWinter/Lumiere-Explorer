import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { wikiDataDirectory } from "../../common/storage-path";
import { categories, documents, flows, users, wikiSchema } from "../schema";
import type { DatabaseService } from "../database.service";

export function onModuleInit(this: DatabaseService) {
  const dataDirectory = wikiDataDirectory();
  mkdirSync(dataDirectory, { recursive: true });
  mkdirSync(path.join(dataDirectory, "flows"), { recursive: true });
  mkdirSync(path.join(dataDirectory, "documents"), { recursive: true });
  const databasePath = path.join(dataDirectory, "lumiere-explorer.sqlite");
  this.database = new Database(databasePath);
  this.database.pragma("journal_mode = WAL");
  this.database.pragma("foreign_keys = ON");
  this.database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK (role IN ('admin', 'member')) DEFAULT 'member',
      display_name TEXT,
      department TEXT,
      job_title TEXT,
      avatar_data TEXT,
      avatar_mime_type TEXT,
      avatar_updated_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      last_login_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      requested_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_otp_challenges_email ON otp_challenges(email, requested_at DESC);

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      parent_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      slug TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL,
      trashed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_categories_parent_id ON categories(parent_id);

    CREATE TABLE IF NOT EXISTS flows (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      original_file_name TEXT NOT NULL,
      storage_key TEXT NOT NULL UNIQUE,
      size_bytes INTEGER NOT NULL,
      file_names_json TEXT NOT NULL,
      extraction_status TEXT NOT NULL DEFAULT 'pending',
      extracted_bytes INTEGER NOT NULL DEFAULT 0,
      entrypoint_file TEXT,
      extracted_at TEXT,
      uploaded_at TEXT NOT NULL,
      uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      trashed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_flows_category_id ON flows(category_id, uploaded_at DESC);

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      original_file_name TEXT NOT NULL,
      storage_key TEXT NOT NULL UNIQUE,
      document_type TEXT NOT NULL CHECK (document_type IN ('markdown', 'pdf', 'image')),
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      trashed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_documents_category_id ON documents(category_id, updated_at DESC);
  `);

  this.migrateFlowCategoryConstraint();
  this.ensureFlowExtractionColumns();
  this.ensureTrashColumns();
  this.ensureUserAccessColumns();
  this.ensureUserProfileColumns();
  this.ensureUserDeletionColumn();
  this.ensureKnowledgeTables();
  this.migrateDescriptionFields();
  this.migrateDocumentTypeConstraint();
  this.ormDatabase = drizzle({ client: this.database, schema: wikiSchema });
  this.ensureConfiguredAdmins();
}
