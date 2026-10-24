import { Injectable, OnModuleInit } from "@nestjs/common";
import path from "node:path";
import { DatabaseService } from "../../database/database.service";
import { isDocumentStorageKeySafe } from "../../common/document-file";
import { wikiDataDirectory } from "../../common/storage-path";
import type { DocumentType } from "../../common/types";
import {
  metadataOnlySearchContent,
  readArchifySearchContent,
  readMarkdownSearchContent,
  type SearchContent,
} from "./search-content";
import {
  SEARCH_PATH_SEPARATOR,
  SNIPPET_MATCH_END,
  SNIPPET_MATCH_START,
  SearchRow,
  SearchKind,
  SearchInput,
  SearchResultRow,
  toFtsQuery,
} from "./search-index.shared";

export * from "./search-index.shared";

/** Bumped when the indexed fields change, so existing databases are rebuilt once. */
const SEARCH_INDEX_VERSION = "search-content-v1";
/** bm25 weights per FTS column: search_id (unindexed), title, content, path_text. */
const BM25_WEIGHTS = "0.0, 10.0, 1.0, 3.0";

type FlowIndexInput = {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  fileNamesJson: string;
  extractedAt?: string | null;
  updatedAt?: string;
  uploadedAt?: string;
};

type DocumentIndexInput = {
  id: string;
  title: string;
  categoryId: string | null;
  originalFileName: string;
  storageKey: string;
  documentType: DocumentType;
  updatedAt: string;
};

type CategoryIndexInput = {
  id: string;
  label: string;
  parentId: string | null;
};

type CachedContent = { contentKey: string; content: string; indexStatus: SearchRow["indexStatus"] };

@Injectable()
export class SearchIndexService implements OnModuleInit {
  constructor(readonly database: DatabaseService) {}

  async onModuleInit() {
    if (!this.isIndexVersionCurrent() || this.isIndexStale()) {
      await this.rebuildIndex();
    }
  }

  async rebuildIndex() {
    const flows = this.database.db.prepare(`
      SELECT id, title, category_id AS categoryId, original_file_name AS originalFileName,
             storage_key AS storageKey, file_names_json AS fileNamesJson,
             extracted_at AS extractedAt, uploaded_at AS updatedAt
      FROM flows
      WHERE trashed_at IS NULL
    `).all() as FlowIndexInput[];
    const documents = this.database.db.prepare(`
      SELECT id, title, category_id AS categoryId, original_file_name AS originalFileName,
             storage_key AS storageKey, document_type AS documentType, updated_at AS updatedAt
      FROM documents
      WHERE trashed_at IS NULL
    `).all() as DocumentIndexInput[];
    const categories = this.activeCategories();
    const cache = this.contentCache();

    const rows: SearchRow[] = [];
    for (const category of categories.values()) {
      rows.push(this.buildCategoryRow(category, categories));
    }
    for (const flow of flows) {
      rows.push(await this.buildFlowRow(flow, categories, cache));
    }
    for (const document of documents) {
      rows.push(await this.buildDocumentRow(document, categories, cache));
    }

    const write = this.database.db.transaction(() => {
      this.database.db.exec("DELETE FROM wiki_search_index");
      if (this.database.isSearchFtsAvailable) {
        this.database.db.exec("DELETE FROM wiki_search_fts");
      }
      for (const row of rows) {
        this.writeRow(row);
      }
      this.database.db.prepare("INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (?, ?)")
        .run(SEARCH_INDEX_VERSION, new Date().toISOString());
    });
    write();
    return { indexed: rows.length, fts: this.database.isSearchFtsAvailable };
  }

  async indexFlow(flow: FlowIndexInput) {
    this.writeRow(await this.buildFlowRow(flow, this.activeCategories(), this.contentCache(this.searchId("flow", flow.id))));
  }

  async indexDocument(document: DocumentIndexInput) {
    this.writeRow(await this.buildDocumentRow(document, this.activeCategories(), this.contentCache(this.searchId("document", document.id))));
  }

  indexCategory(category: CategoryIndexInput) {
    this.writeRow(this.buildCategoryRow(category, this.activeCategories()));
  }

  remove(kind: SearchKind, entityId: string) {
    const id = this.searchId(kind, entityId);
    this.database.db.prepare("DELETE FROM wiki_search_index WHERE id = ?").run(id);
    if (this.database.isSearchFtsAvailable) {
      this.database.db.prepare("DELETE FROM wiki_search_fts WHERE search_id = ?").run(id);
    }
  }

  search(input: SearchInput) {
    const query = input.q.trim();
    if (!query) {
      return { page: input.page, limit: input.limit, total: 0, items: [], index: { fts: this.database.isSearchFtsAvailable } };
    }

    const offset = (input.page - 1) * input.limit;
    const conditions = ["search.entity_kind IN ('category', 'flow', 'document')"];
    const parameters: unknown[] = [];
    let scope = "";
    if (input.kind) {
      conditions.push("search.entity_kind = ?");
      parameters.push(input.kind);
    }
    if (input.categoryId) {
      // The chosen Folder and every Folder below it.
      scope = `
        WITH RECURSIVE scope(id) AS (
          SELECT ?
          UNION
          SELECT categories.id FROM categories
          INNER JOIN scope ON categories.parent_id = scope.id
          WHERE categories.trashed_at IS NULL
        )
      `;
      conditions.push("search.category_id IN (SELECT id FROM scope)");
    }
    const scopeParameters = input.categoryId ? [input.categoryId] : [];
    const where = conditions.join(" AND ");
    if (this.database.isSearchFtsAvailable) {
      const matchQuery = toFtsQuery(query);
      const ftsWhere = `${where} AND wiki_search_fts MATCH ?`;
      const total = (this.database.db.prepare(`
        ${scope}
        SELECT COUNT(*) AS count
        FROM wiki_search_index search
        INNER JOIN wiki_search_fts ON wiki_search_fts.search_id = search.id
        WHERE ${ftsWhere}
      `).get(...scopeParameters, ...parameters, matchQuery) as { count: number }).count;
      const rows = this.database.db.prepare(`
        ${scope}
        SELECT
          search.entity_kind AS kind,
          search.entity_id AS id,
          search.category_id AS categoryId,
          search.title,
          search.index_status AS indexStatus,
          search.updated_at AS updatedAt,
          COALESCE(NULLIF(snippet(wiki_search_fts, -1, ?, ?, '…', 16), ''), search.title) AS snippet
        FROM wiki_search_index search
        INNER JOIN wiki_search_fts ON wiki_search_fts.search_id = search.id
        WHERE ${ftsWhere}
        ORDER BY bm25(wiki_search_fts, ${BM25_WEIGHTS}), search.updated_at DESC
        LIMIT ? OFFSET ?
      `).all(
        ...scopeParameters,
        SNIPPET_MATCH_START,
        SNIPPET_MATCH_END,
        ...parameters,
        matchQuery,
        input.limit,
        offset,
      ) as SearchResultRow[];
      return { page: input.page, limit: input.limit, total, items: rows, index: { fts: true } };
    }

    const like = `%${query.toLocaleLowerCase("vi").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
    const likeWhere = `${where} AND lower(search.title || ' ' || search.content || ' ' || search.path_text) LIKE ? ESCAPE '\\'`;
    const total = (this.database.db.prepare(`${scope} SELECT COUNT(*) AS count FROM wiki_search_index search WHERE ${likeWhere}`)
      .get(...scopeParameters, ...parameters, like) as { count: number }).count;
    const rows = this.database.db.prepare(`
      ${scope}
      SELECT
        search.entity_kind AS kind,
        search.entity_id AS id,
        search.category_id AS categoryId,
        search.title,
        search.index_status AS indexStatus,
        search.updated_at AS updatedAt,
        search.title AS snippet
      FROM wiki_search_index search
      WHERE ${likeWhere}
      ORDER BY search.updated_at DESC
      LIMIT ? OFFSET ?
    `).all(...scopeParameters, ...parameters, like, input.limit, offset) as SearchResultRow[];
    return { page: input.page, limit: input.limit, total, items: rows, index: { fts: false } };
  }

  private isIndexVersionCurrent() {
    return Boolean(this.database.db.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").get(SEARCH_INDEX_VERSION));
  }

  /** True when the index no longer mirrors the active Folders and Files, for example after an interrupted write. */
  private isIndexStale() {
    const expected = (this.database.db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM categories WHERE trashed_at IS NULL)
        + (SELECT COUNT(*) FROM flows WHERE trashed_at IS NULL)
        + (SELECT COUNT(*) FROM documents WHERE trashed_at IS NULL) AS count
    `).get() as { count: number }).count;
    const indexed = (this.database.db.prepare("SELECT COUNT(*) AS count FROM wiki_search_index").get() as { count: number }).count;
    const invalid = (this.database.db.prepare(`
      SELECT COUNT(*) AS count
      FROM wiki_search_index search
      LEFT JOIN categories ON search.entity_kind = 'category' AND categories.id = search.entity_id
      LEFT JOIN flows ON search.entity_kind = 'flow' AND flows.id = search.entity_id
      LEFT JOIN documents ON search.entity_kind = 'document' AND documents.id = search.entity_id
      WHERE (
        search.entity_kind = 'category'
        AND (categories.id IS NULL OR categories.trashed_at IS NOT NULL OR search.title <> categories.label)
      )
      OR (
        search.entity_kind = 'flow'
        AND (flows.id IS NULL OR flows.trashed_at IS NOT NULL OR search.title <> flows.original_file_name)
      )
      OR (
        search.entity_kind = 'document'
        AND (documents.id IS NULL OR documents.trashed_at IS NOT NULL OR search.title <> documents.original_file_name)
      )
      OR search.entity_kind NOT IN ('category', 'flow', 'document')
    `).get() as { count: number }).count;
    return expected !== indexed || invalid > 0;
  }

  private activeCategories() {
    const rows = this.database.db.prepare(`
      SELECT id, label, parent_id AS parentId FROM categories WHERE trashed_at IS NULL
    `).all() as CategoryIndexInput[];
    return new Map(rows.map((row) => [row.id, row]));
  }

  /** Folder labels from the top level down to `categoryId`, joined for the path column. */
  private folderPath(categoryId: string | null, categories: Map<string, CategoryIndexInput>) {
    const labels: string[] = [];
    const seen = new Set<string>();
    let current = categoryId ? categories.get(categoryId) : undefined;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      labels.unshift(current.label);
      current = current.parentId ? categories.get(current.parentId) : undefined;
    }
    return labels.join(SEARCH_PATH_SEPARATOR);
  }

  /** Extracted text keyed by search row, so a rebuild only rereads Files whose content changed. */
  private contentCache(searchId?: string) {
    const rows = (searchId
      ? this.database.db.prepare("SELECT id, content, content_key AS contentKey, index_status AS indexStatus FROM wiki_search_index WHERE id = ?").all(searchId)
      : this.database.db.prepare("SELECT id, content, content_key AS contentKey, index_status AS indexStatus FROM wiki_search_index").all()
    ) as Array<CachedContent & { id: string }>;
    return new Map(rows.map((row) => [row.id, row]));
  }

  private buildCategoryRow(category: CategoryIndexInput, categories: Map<string, CategoryIndexInput>): SearchRow {
    return {
      id: this.searchId("category", category.id),
      entityKind: "category",
      entityId: category.id,
      categoryId: category.parentId,
      title: category.label,
      content: "",
      contentKey: "",
      pathText: this.folderPath(category.parentId, categories),
      indexStatus: "ready",
      updatedAt: new Date().toISOString(),
    };
  }

  private async buildFlowRow(flow: FlowIndexInput, categories: Map<string, CategoryIndexInput>, cache: Map<string, CachedContent>) {
    const id = this.searchId("flow", flow.id);
    const updatedAt = flow.updatedAt ?? flow.uploadedAt ?? new Date().toISOString();
    const contentKey = `${flow.storageKey}|${flow.extractedAt ?? updatedAt}`;
    const content = await this.cachedContent(id, contentKey, cache, () => readArchifySearchContent(
      this.flowExtractedDirectory(flow.id),
      parseFileNames(flow.fileNamesJson),
    ));
    return {
      id,
      entityKind: "flow" as const,
      entityId: flow.id,
      categoryId: flow.categoryId,
      title: flow.originalFileName,
      content: content.content,
      contentKey,
      pathText: this.folderPath(flow.categoryId, categories),
      indexStatus: content.indexStatus,
      updatedAt,
    } satisfies SearchRow;
  }

  private async buildDocumentRow(document: DocumentIndexInput, categories: Map<string, CategoryIndexInput>, cache: Map<string, CachedContent>) {
    const id = this.searchId("document", document.id);
    const contentKey = `${document.storageKey}|${document.updatedAt}`;
    const content = metadataOnlySearchContent(document.documentType)
      ?? await this.cachedContent(id, contentKey, cache, () => this.readDocumentContent(document));
    return {
      id,
      entityKind: "document" as const,
      entityId: document.id,
      categoryId: document.categoryId,
      title: document.originalFileName,
      content: content.content,
      contentKey,
      pathText: this.folderPath(document.categoryId, categories),
      indexStatus: content.indexStatus,
      updatedAt: document.updatedAt,
    } satisfies SearchRow;
  }

  private async cachedContent(id: string, contentKey: string, cache: Map<string, CachedContent>, read: () => Promise<SearchContent>) {
    const cached = cache.get(id);
    if (cached && cached.contentKey === contentKey && cached.indexStatus !== "pending") {
      return { content: cached.content, indexStatus: cached.indexStatus };
    }
    return read();
  }

  private readDocumentContent(document: DocumentIndexInput) {
    if (!isDocumentStorageKeySafe(document.storageKey, document.documentType)) {
      return Promise.resolve<SearchContent>({ content: "", indexStatus: "failed" });
    }
    return readMarkdownSearchContent(path.join(wikiDataDirectory(), "documents", document.storageKey));
  }

  private flowExtractedDirectory(flowId: string) {
    return path.join(wikiDataDirectory(), "flows", path.basename(flowId));
  }

  private writeRow(row: SearchRow) {
    const write = this.database.db.transaction(() => {
      this.database.db.prepare(`
        INSERT INTO wiki_search_index (id, entity_kind, entity_id, category_id, title, content, content_key, path_text, index_status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(entity_kind, entity_id) DO UPDATE SET
          category_id = excluded.category_id,
          title = excluded.title,
          content = excluded.content,
          content_key = excluded.content_key,
          path_text = excluded.path_text,
          index_status = excluded.index_status,
          updated_at = excluded.updated_at
      `).run(
        row.id,
        row.entityKind,
        row.entityId,
        row.categoryId,
        row.title,
        row.content,
        row.contentKey,
        row.pathText,
        row.indexStatus,
        row.updatedAt,
      );
      if (this.database.isSearchFtsAvailable) {
        this.database.db.prepare("DELETE FROM wiki_search_fts WHERE search_id = ?").run(row.id);
        this.database.db.prepare(`
          INSERT INTO wiki_search_fts(search_id, title, content, path_text)
          VALUES (?, ?, ?, ?)
        `).run(row.id, row.title, row.content, row.pathText);
      }
    });
    write();
  }

  private searchId(kind: SearchKind, entityId: string) {
    return `${kind}:${entityId}`;
  }
}

function parseFileNames(fileNamesJson: string) {
  try {
    const value = JSON.parse(fileNamesJson) as unknown;
    return Array.isArray(value) ? value.filter((name): name is string => typeof name === "string") : [];
  } catch {
    return [];
  }
}
