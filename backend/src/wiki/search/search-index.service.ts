import { Injectable, OnModuleInit } from "@nestjs/common";

import { DatabaseService } from "../../database/database.service";
import type { DocumentType } from "../../common/types";

type SearchKind = "category" | "flow" | "document";
type SearchStatus = "pending" | "ready" | "metadata_only" | "failed";
type SearchRow = {
  id: string;
  entityKind: SearchKind;
  entityId: string;
  categoryId: string | null;
  title: string;
  content: string;
  pathText: string;
  indexStatus: SearchStatus;
  updatedAt: string;
};

type SearchInput = {
  q: string;
  kind?: SearchKind;
  categoryId?: string;
  page: number;
  limit: number;
};

@Injectable()
export class SearchIndexService implements OnModuleInit {
  constructor(private readonly database: DatabaseService) {}

  async onModuleInit() {
    const expected = (this.database.db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM flows WHERE trashed_at IS NULL)
        + (SELECT COUNT(*) FROM documents WHERE trashed_at IS NULL) AS count
    `).get() as { count: number }).count;
    const indexed = (this.database.db.prepare("SELECT COUNT(*) AS count FROM wiki_search_index").get() as { count: number }).count;
    const invalid = (this.database.db.prepare(`
      SELECT COUNT(*) AS count
      FROM wiki_search_index search
      LEFT JOIN flows ON search.entity_kind = 'flow' AND flows.id = search.entity_id
      LEFT JOIN documents ON search.entity_kind = 'document' AND documents.id = search.entity_id
      WHERE (
        search.entity_kind = 'flow'
        AND (
          flows.id IS NULL
          OR flows.trashed_at IS NOT NULL
          OR search.title <> flows.original_file_name
          OR search.content <> ''
          OR search.path_text <> ''
          OR search.index_status <> 'ready'
        )
      )
      OR (
        search.entity_kind = 'document'
        AND (
          documents.id IS NULL
          OR documents.trashed_at IS NOT NULL
          OR search.title <> documents.original_file_name
          OR search.content <> ''
          OR search.path_text <> ''
          OR search.index_status <> 'ready'
        )
      )
      OR search.entity_kind NOT IN ('flow', 'document')
    `).get() as { count: number }).count;
    if (expected !== indexed || invalid > 0) {
      await this.rebuildIndex();
    }
  }

  async rebuildIndex() {
    const flows = this.database.db.prepare(`
      SELECT id, title, category_id AS categoryId, original_file_name AS originalFileName,
             storage_key AS storageKey, file_names_json AS fileNamesJson, uploaded_at AS updatedAt
      FROM flows
      WHERE trashed_at IS NULL
    `).all() as Array<{
      id: string;
      title: string;
      categoryId: string | null;
      originalFileName: string;
      storageKey: string;
      fileNamesJson: string;
      updatedAt: string;
    }>;
    const documents = this.database.db.prepare(`
      SELECT id, title, category_id AS categoryId, original_file_name AS originalFileName,
             storage_key AS storageKey, document_type AS documentType, updated_at AS updatedAt
      FROM documents
      WHERE trashed_at IS NULL
    `).all() as Array<{
      id: string;
      title: string;
      categoryId: string | null;
      originalFileName: string;
      storageKey: string;
      documentType: DocumentType;
      updatedAt: string;
    }>;

    const rows: SearchRow[] = [];
    for (const flow of flows) {
      rows.push(await this.buildFlowRow(flow));
    }
    for (const document of documents) {
      rows.push(await this.buildDocumentRow(document));
    }

    const write = this.database.db.transaction(() => {
      this.database.db.exec("DELETE FROM wiki_search_index");
      if (this.database.isSearchFtsAvailable) {
        this.database.db.exec("DELETE FROM wiki_search_fts");
      }
      for (const row of rows) {
        this.writeRow(row);
      }
    });
    write();
    return { indexed: rows.length, fts: this.database.isSearchFtsAvailable };
  }

  async indexFlow(flow: {
    id: string;
    title: string;
    categoryId: string | null;
    originalFileName: string;
    storageKey: string;
    fileNamesJson: string;
    updatedAt?: string;
    uploadedAt?: string;
  }) {
    this.writeRow(await this.buildFlowRow(flow));
  }

  async indexDocument(document: {
    id: string;
    title: string;
    categoryId: string | null;
    originalFileName: string;
    storageKey: string;
    documentType: DocumentType;
    updatedAt: string;
  }) {
    this.writeRow(await this.buildDocumentRow(document));
  }

  indexCategory(category: {
    id: string;
  }) {
    // Categories remain navigable in Finder but are not searchable files.
    this.remove("category", category.id);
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
    const conditions = ["search.entity_kind IN ('flow', 'document')"];
    const parameters: unknown[] = [];
    if (input.kind) {
      conditions.push("search.entity_kind = ?");
      parameters.push(input.kind);
    }
    if (input.categoryId) {
      conditions.push("search.category_id = ?");
      parameters.push(input.categoryId);
    }
    const where = conditions.join(" AND ");
    if (this.database.isSearchFtsAvailable) {
      const matchQuery = toFtsQuery(query);
      const ftsWhere = `${where} AND wiki_search_fts MATCH ?`;
      const total = (this.database.db.prepare(`
        SELECT COUNT(*) AS count
        FROM wiki_search_index search
        INNER JOIN wiki_search_fts ON wiki_search_fts.search_id = search.id
        WHERE ${ftsWhere}
      `).get(...parameters, matchQuery) as { count: number }).count;
      const rows = this.database.db.prepare(`
        SELECT
          search.entity_kind AS kind,
          search.entity_id AS id,
          search.category_id AS categoryId,
          search.title,
          search.index_status AS indexStatus,
          search.updated_at AS updatedAt,
          COALESCE(NULLIF(snippet(wiki_search_fts, 2, '', '', '…', 22), ''), search.title) AS snippet
        FROM wiki_search_index search
        INNER JOIN wiki_search_fts ON wiki_search_fts.search_id = search.id
        WHERE ${ftsWhere}
        ORDER BY bm25(wiki_search_fts), search.updated_at DESC
        LIMIT ? OFFSET ?
      `).all(...parameters, matchQuery, input.limit, offset) as SearchResultRow[];
      return { page: input.page, limit: input.limit, total, items: rows, index: { fts: true } };
    }

    const like = `%${query.toLocaleLowerCase("vi").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
    const likeWhere = `${where} AND lower(search.title || ' ' || search.content || ' ' || search.path_text) LIKE ? ESCAPE '\\'`;
    const total = (this.database.db.prepare(`SELECT COUNT(*) AS count FROM wiki_search_index search WHERE ${likeWhere}`).get(...parameters, like) as { count: number }).count;
    const rows = this.database.db.prepare(`
      SELECT
        search.entity_kind AS kind,
        search.entity_id AS id,
        search.category_id AS categoryId,
        search.title,
        search.index_status AS indexStatus,
        search.updated_at AS updatedAt,
        COALESCE(NULLIF(search.content, ''), search.title) AS snippet
      FROM wiki_search_index search
      WHERE ${likeWhere}
      ORDER BY search.updated_at DESC
      LIMIT ? OFFSET ?
    `).all(...parameters, like, input.limit, offset) as SearchResultRow[];
    return { page: input.page, limit: input.limit, total, items: rows, index: { fts: false } };
  }

  private async buildFlowRow(flow: {
    id: string;
    title: string;
    categoryId: string | null;
    originalFileName: string;
    storageKey: string;
    fileNamesJson: string;
    updatedAt?: string;
    uploadedAt?: string;
  }) {
    return {
      id: this.searchId("flow", flow.id),
      entityKind: "flow" as const,
      entityId: flow.id,
      categoryId: flow.categoryId,
      title: flow.originalFileName,
      content: "",
      pathText: "",
      indexStatus: "ready" as const,
      updatedAt: flow.updatedAt ?? flow.uploadedAt ?? new Date().toISOString(),
    } satisfies SearchRow;
  }

  private async buildDocumentRow(document: {
    id: string;
    title: string;
    categoryId: string | null;
    originalFileName: string;
    storageKey: string;
    documentType: DocumentType;
    updatedAt: string;
  }) {
    return {
      id: this.searchId("document", document.id),
      entityKind: "document" as const,
      entityId: document.id,
      categoryId: document.categoryId,
      title: document.originalFileName,
      content: "",
      pathText: "",
      indexStatus: "ready" as const,
      updatedAt: document.updatedAt,
    } satisfies SearchRow;
  }

  private writeRow(row: SearchRow) {
    const write = this.database.db.transaction(() => {
      this.database.db.prepare(`
        INSERT INTO wiki_search_index (id, entity_kind, entity_id, category_id, title, content, path_text, index_status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(entity_kind, entity_id) DO UPDATE SET
          category_id = excluded.category_id,
          title = excluded.title,
          content = excluded.content,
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

type SearchResultRow = {
  kind: SearchKind;
  id: string;
  categoryId: string | null;
  title: string;
  indexStatus: SearchStatus;
  updatedAt: string;
  snippet: string;
};

function toFtsQuery(value: string) {
  const terms = value.match(/[\p{L}\p{N}_-]+/gu) ?? [];
  return terms.slice(0, 12).map((term) => `"${term.replaceAll('"', '""')}"`).join(" AND ") || '""';
}
