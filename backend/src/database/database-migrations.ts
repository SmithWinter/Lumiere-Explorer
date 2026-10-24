import Database from "better-sqlite3";

export class DatabaseMigrations {
  readonly db: Database.Database;
  searchFtsAvailable: boolean = false;

  constructor(db: Database.Database) {
    this.db = db;
  }

  /** Applies every schema creation and migration step in dependency order. */
  run() {
    this.createBaseTables();
    this.migrateFlowCategoryConstraint();
    this.ensureFlowExtractionColumns();
    this.ensureTrashColumns();
    this.ensureUserAccessColumns();
    this.ensureUserProfileColumns();
    this.ensureUserDeletionColumn();
    this.ensureKnowledgeTables();
    this.migrateDescriptionFields();
    this.migrateDocumentTypeConstraint();
    this.ensureSearchContentKeyColumn();
  }

  /** Creates the canonical tables and indexes when the database file is new. */
  private createBaseTables() {
    this.db.exec(`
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
  }

  private migrateFlowCategoryConstraint() {
    const categoryColumn = this.db
      .prepare("PRAGMA table_info(flows)")
      .all()
      .find((column) => (column as { name?: string }).name === "category_id") as { notnull?: number } | undefined;

    if (!categoryColumn || categoryColumn.notnull !== 1) {
      return;
    }

    this.db.pragma("foreign_keys = OFF");
    try {
      const migrate = this.db.transaction(() => {
        this.db.exec(`
          DROP INDEX IF EXISTS idx_flows_category_id;
          ALTER TABLE flows RENAME TO flows_legacy;

          CREATE TABLE flows (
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
            uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT
          );

          INSERT INTO flows (
            id, title, category_id, original_file_name, storage_key,
            size_bytes, file_names_json, uploaded_at, uploaded_by
          )
          SELECT id, title, category_id, original_file_name, storage_key,
                 size_bytes, file_names_json, uploaded_at, uploaded_by
          FROM flows_legacy;

          DROP TABLE flows_legacy;
          CREATE INDEX idx_flows_category_id ON flows(category_id, uploaded_at DESC);
        `);
      });
      migrate();
    } finally {
      this.db.pragma("foreign_keys = ON");
    }
  }

  private ensureFlowExtractionColumns() {
    const columns = new Set(
      (this.db.prepare("PRAGMA table_info(flows)").all() as { name?: string }[])
        .map((column) => column.name)
        .filter((name): name is string => Boolean(name)),
    );
    const missingColumns = [
      ["extraction_status", "TEXT NOT NULL DEFAULT 'pending'"],
      ["extracted_bytes", "INTEGER NOT NULL DEFAULT 0"],
      ["entrypoint_file", "TEXT"],
      ["extracted_at", "TEXT"],
    ] as const;

    for (const [name, definition] of missingColumns) {
      if (!columns.has(name)) {
        this.db.exec(`ALTER TABLE flows ADD COLUMN ${name} ${definition}`);
      }
    }
  }

  private ensureTrashColumns() {
    const tables = ["categories", "flows", "documents"] as const;
    for (const table of tables) {
      const columns = new Set(
        (this.db.prepare(`PRAGMA table_info(${table})`).all() as { name?: string }[])
          .map((column) => column.name)
          .filter((name): name is string => Boolean(name)),
      );
      if (!columns.has("trashed_at")) {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN trashed_at TEXT`);
      }
      this.db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_trashed_at ON ${table}(trashed_at)`);
    }
  }

  private ensureUserAccessColumns() {
    const columns = new Set(
      (this.db.prepare("PRAGMA table_info(users)").all() as { name?: string }[])
        .map((column) => column.name)
        .filter((name): name is string => Boolean(name)),
    );
    if (!columns.has("is_active")) {
      this.db.exec("ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1");
    }
    this.db.exec("CREATE INDEX IF NOT EXISTS idx_users_active_email ON users(email, is_active)");
  }

  private ensureUserProfileColumns() {
    const columns = new Set(
      (this.db.prepare("PRAGMA table_info(users)").all() as { name?: string }[])
        .map((column) => column.name)
        .filter((name): name is string => Boolean(name)),
    );
    const missingColumns = [
      ["display_name", "TEXT"],
      ["department", "TEXT"],
      ["job_title", "TEXT"],
      ["avatar_data", "TEXT"],
      ["avatar_mime_type", "TEXT"],
      ["avatar_updated_at", "TEXT"],
    ] as const;

    for (const [name, definition] of missingColumns) {
      if (!columns.has(name)) {
        this.db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
      }
    }
  }

  private ensureUserDeletionColumn() {
    if (!this.hasColumn("users", "deleted_at")) {
      this.db.exec("ALTER TABLE users ADD COLUMN deleted_at TEXT");
    }
    this.db.exec("CREATE INDEX IF NOT EXISTS idx_users_deleted_at ON users(deleted_at)");
  }

  /** Remembers which stored File the indexed text came from, so a rebuild can reuse it. */
  private ensureSearchContentKeyColumn() {
    if (!this.hasColumn("wiki_search_index", "content_key")) {
      this.db.exec("ALTER TABLE wiki_search_index ADD COLUMN content_key TEXT NOT NULL DEFAULT ''");
    }
  }

  private ensureKnowledgeTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS content_versions (
        id TEXT PRIMARY KEY,
        entity_kind TEXT NOT NULL CHECK (entity_kind IN ('flow', 'document')),
        entity_id TEXT NOT NULL,
        version_number INTEGER NOT NULL,
        operation TEXT NOT NULL CHECK (operation IN ('created', 'updated', 'restored', 'legacy')),
        storage_key TEXT NOT NULL,
        original_file_name TEXT NOT NULL,
        document_type TEXT,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        source TEXT NOT NULL DEFAULT 'mutation' CHECK (source IN ('mutation', 'restore', 'legacy')),
        UNIQUE (entity_kind, entity_id, version_number)
      );
      CREATE INDEX IF NOT EXISTS idx_content_versions_entity ON content_versions(entity_kind, entity_id, version_number DESC);

      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        action TEXT NOT NULL,
        entity_kind TEXT NOT NULL,
        entity_id TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_events_created_at ON audit_events(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_events_entity ON audit_events(entity_kind, entity_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_events_actor ON audit_events(actor_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS wiki_search_index (
        id TEXT PRIMARY KEY,
        entity_kind TEXT NOT NULL CHECK (entity_kind IN ('category', 'flow', 'document')),
        entity_id TEXT NOT NULL,
        category_id TEXT,
        title TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        path_text TEXT NOT NULL DEFAULT '',
        index_status TEXT NOT NULL DEFAULT 'pending' CHECK (index_status IN ('pending', 'ready', 'metadata_only', 'failed')),
        updated_at TEXT NOT NULL,
        UNIQUE (entity_kind, entity_id)
      );
      CREATE INDEX IF NOT EXISTS idx_wiki_search_category ON wiki_search_index(category_id, updated_at DESC);

      INSERT OR IGNORE INTO schema_migrations(version, applied_at)
      VALUES ('knowledge-core-v1', '${new Date().toISOString()}');
    `);

    try {
      this.db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS wiki_search_fts USING fts5(
          search_id UNINDEXED,
          title,
          content,
          path_text,
          tokenize = 'unicode61 remove_diacritics 2'
        );
      `);
      this.searchFtsAvailable = true;
    } catch {
      // SQLite builds without FTS5 still retain the canonical index and use a
      // bounded LIKE fallback in SearchIndexService.
      this.searchFtsAvailable = false;
    }
  }

  private migrateDescriptionFields() {
    const domainTables = ["categories", "flows", "documents"] as const;
    const hasLegacyDescription = domainTables.some((table) => this.hasColumn(table, "description"))
      || this.hasColumn("wiki_search_index", "description");
    const hasLegacyFts = this.tableExists("wiki_search_fts")
      && this.hasColumn("wiki_search_fts", "description");

    if (!hasLegacyDescription && !hasLegacyFts) {
      return;
    }

    this.db.pragma("foreign_keys = OFF");
    try {
      const migrate = this.db.transaction(() => {
        if (this.hasColumn("categories", "description")) {
          this.db.exec(`
            DROP INDEX IF EXISTS idx_categories_parent_id;
            DROP INDEX IF EXISTS idx_categories_trashed_at;
            ALTER TABLE categories RENAME TO categories_description_legacy;
            CREATE TABLE categories (
              id TEXT PRIMARY KEY,
              label TEXT NOT NULL,
              parent_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
              slug TEXT NOT NULL UNIQUE,
              created_at TEXT NOT NULL,
              created_by TEXT NOT NULL,
              trashed_at TEXT
            );
            INSERT INTO categories (id, label, parent_id, slug, created_at, created_by, trashed_at)
            SELECT id, label, parent_id, slug, created_at, created_by, trashed_at
            FROM categories_description_legacy;
            DROP TABLE categories_description_legacy;
            CREATE INDEX idx_categories_parent_id ON categories(parent_id);
            CREATE INDEX idx_categories_trashed_at ON categories(trashed_at);
          `);
        }

        if (this.hasColumn("flows", "description")) {
          this.db.exec(`
            DROP INDEX IF EXISTS idx_flows_category_id;
            DROP INDEX IF EXISTS idx_flows_trashed_at;
            ALTER TABLE flows RENAME TO flows_description_legacy;
            CREATE TABLE flows (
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
            INSERT INTO flows (
              id, title, category_id, original_file_name, storage_key, size_bytes,
              file_names_json, extraction_status, extracted_bytes, entrypoint_file,
              extracted_at, uploaded_at, uploaded_by, trashed_at
            )
            SELECT id, title, category_id, original_file_name, storage_key, size_bytes,
              file_names_json, extraction_status, extracted_bytes, entrypoint_file,
              extracted_at, uploaded_at, uploaded_by, trashed_at
            FROM flows_description_legacy;
            DROP TABLE flows_description_legacy;
            CREATE INDEX idx_flows_category_id ON flows(category_id, uploaded_at DESC);
            CREATE INDEX idx_flows_trashed_at ON flows(trashed_at);
          `);
        }

        if (this.hasColumn("documents", "description")) {
          this.db.exec(`
            DROP INDEX IF EXISTS idx_documents_category_id;
            DROP INDEX IF EXISTS idx_documents_trashed_at;
            ALTER TABLE documents RENAME TO documents_description_legacy;
            CREATE TABLE documents (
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
            INSERT INTO documents (
              id, title, category_id, original_file_name, storage_key, document_type,
              mime_type, size_bytes, created_at, updated_at, created_by, trashed_at
            )
            SELECT id, title, category_id, original_file_name, storage_key, document_type,
              mime_type, size_bytes, created_at, updated_at, created_by, trashed_at
            FROM documents_description_legacy;
            DROP TABLE documents_description_legacy;
            CREATE INDEX idx_documents_category_id ON documents(category_id, updated_at DESC);
            CREATE INDEX idx_documents_trashed_at ON documents(trashed_at);
          `);
        }

        if (this.hasColumn("wiki_search_index", "description")) {
          this.db.exec(`
            DROP INDEX IF EXISTS idx_wiki_search_category;
            ALTER TABLE wiki_search_index RENAME TO wiki_search_index_description_legacy;
            CREATE TABLE wiki_search_index (
              id TEXT PRIMARY KEY,
              entity_kind TEXT NOT NULL CHECK (entity_kind IN ('category', 'flow', 'document')),
              entity_id TEXT NOT NULL,
              category_id TEXT,
              title TEXT NOT NULL,
              content TEXT NOT NULL DEFAULT '',
              path_text TEXT NOT NULL DEFAULT '',
              index_status TEXT NOT NULL DEFAULT 'pending' CHECK (index_status IN ('pending', 'ready', 'metadata_only', 'failed')),
              updated_at TEXT NOT NULL,
              UNIQUE (entity_kind, entity_id)
            );
            INSERT INTO wiki_search_index (
              id, entity_kind, entity_id, category_id, title, content, path_text, index_status, updated_at
            )
            SELECT id, entity_kind, entity_id, category_id, title, content, path_text, index_status, updated_at
            FROM wiki_search_index_description_legacy;
            DROP TABLE wiki_search_index_description_legacy;
            CREATE INDEX idx_wiki_search_category ON wiki_search_index(category_id, updated_at DESC);
          `);
        }

      });
      migrate();

      if (this.tableExists("wiki_search_fts")) {
        this.db.exec("DROP TABLE wiki_search_fts;");
      }

      let ftsAvailable = false;
      try {
        this.db.exec(`
          CREATE VIRTUAL TABLE wiki_search_fts USING fts5(
            search_id UNINDEXED,
            title,
            content,
            path_text,
            tokenize = 'unicode61 remove_diacritics 2'
          );
          INSERT INTO wiki_search_fts(search_id, title, content, path_text)
          SELECT id, title, content, path_text FROM wiki_search_index;
        `);
        ftsAvailable = true;
      } catch {
        // SQLite builds without FTS5 continue with the canonical index and the
        // bounded LIKE fallback in SearchIndexService.
        ftsAvailable = false;
      }

      this.db.prepare(`
        INSERT OR REPLACE INTO schema_migrations(version, applied_at)
        VALUES (?, ?)
      `).run("description-fields-removed-v1", new Date().toISOString());
      this.searchFtsAvailable = ftsAvailable;
    } catch (error) {
      this.searchFtsAvailable = false;
      throw error;
    } finally {
      this.db.pragma("foreign_keys = ON");
    }
  }

  private migrateDocumentTypeConstraint() {
    const table = this.db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'documents' LIMIT 1")
      .get() as { sql?: string } | undefined;
    if (!table?.sql || /['\"]image['\"]/.test(table.sql)) {
      return;
    }

    this.db.pragma("foreign_keys = OFF");
    try {
      const migrate = this.db.transaction(() => {
        this.db.exec(`
          DROP INDEX IF EXISTS idx_documents_category_id;
          DROP INDEX IF EXISTS idx_documents_trashed_at;
          ALTER TABLE documents RENAME TO documents_image_legacy;
          CREATE TABLE documents (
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
          INSERT INTO documents (
            id, title, category_id, original_file_name, storage_key, document_type,
            mime_type, size_bytes, created_at, updated_at, created_by, trashed_at
          )
          SELECT id, title, category_id, original_file_name, storage_key, document_type,
            mime_type, size_bytes, created_at, updated_at, created_by, trashed_at
          FROM documents_image_legacy;
          DROP TABLE documents_image_legacy;
          CREATE INDEX idx_documents_category_id ON documents(category_id, updated_at DESC);
          CREATE INDEX idx_documents_trashed_at ON documents(trashed_at);
        `);
      });
      migrate();
      this.db.prepare(`
        INSERT OR REPLACE INTO schema_migrations(version, applied_at)
        VALUES (?, ?)
      `).run("document-image-type-v1", new Date().toISOString());
    } finally {
      this.db.pragma("foreign_keys = ON");
    }
  }

  private hasColumn(table: string, column: string) {
    return (this.db.prepare(`PRAGMA table_info(${table})`).all() as { name?: string }[])
      .some((item) => item.name === column);
  }

  private tableExists(table: string) {
    return Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
  }
}
