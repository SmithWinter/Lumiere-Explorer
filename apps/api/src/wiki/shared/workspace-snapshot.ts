import { asc, desc, isNull } from "drizzle-orm";
import { DatabaseService } from "../../database/database.service";
import type { AuthUser } from "../../common/types";
import { appConfig } from "../../config/app-config";
import { categories, documents, flows } from "../../database/schema";

import {
  CategoryRow,
  FlowRow,
  DocumentRow,
  WikiWorkspaceSnapshot,
  mapCategory,
  mapFlow,
  mapDocument,
} from "./wiki-records";

const WORKSPACE_CACHE_TTL_MS = 15_000;

export class WorkspaceSnapshot {
  private readonly workspaceCacheEnabled = appConfig().isProduction;
  private workspaceCache: { expiresAt: number; snapshot: WikiWorkspaceSnapshot } | null = null;

  constructor(private readonly database: DatabaseService) {}

  getWorkspace(user: AuthUser) {
    const now = Date.now();
    if (this.workspaceCacheEnabled && this.workspaceCache && this.workspaceCache.expiresAt > now) {
      return {
        user,
        ...this.workspaceCache.snapshot,
      };
    }

    const categoryRows = this.database.orm
      .select()
      .from(categories)
      .where(isNull(categories.trashedAt))
      .orderBy(asc(categories.createdAt), asc(categories.label))
      .all() as CategoryRow[];
    const flowRows = this.database.orm
      .select()
      .from(flows)
      .where(isNull(flows.trashedAt))
      .orderBy(desc(flows.uploadedAt))
      .all() as FlowRow[];
    const documentRows = this.database.orm
      .select()
      .from(documents)
      .where(isNull(documents.trashedAt))
      .orderBy(desc(documents.updatedAt))
      .all() as DocumentRow[];
    const snapshot: WikiWorkspaceSnapshot = {
      categories: categoryRows.map(mapCategory),
      flows: flowRows.map(mapFlow),
      documents: documentRows.map(mapDocument),
    };
    if (this.workspaceCacheEnabled) {
      this.workspaceCache = {
        expiresAt: now + WORKSPACE_CACHE_TTL_MS,
        snapshot,
      };
    }
    return { user, ...snapshot };
  }

  invalidateWorkspaceCache() {
    this.workspaceCache = null;
  }
}
