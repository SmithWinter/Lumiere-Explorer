import { AuditService } from "../../audit/audit.service";
import { DatabaseService } from "../../database/database.service";
import { SearchIndexService } from "../search/search-index.service";
import { VersionService } from "../versions/version.service";
import type { WikiContext } from "../shared/wiki-context";
import type { WikiStorage } from "../shared/wiki-storage";
import type { WorkspaceSnapshot } from "../shared/workspace-snapshot";
import { pasteItems } from "./operations/paste-items";

export class PasteDomain {
  readonly database: DatabaseService;
  readonly searchIndex: SearchIndexService;
  readonly versionService: VersionService;
  readonly auditService: AuditService;
  readonly storage: WikiStorage;
  readonly workspace: WorkspaceSnapshot;

  constructor(context: WikiContext) {
    this.database = context.database;
    this.searchIndex = context.searchIndex;
    this.versionService = context.versionService;
    this.auditService = context.auditService;
    this.storage = context.storage;
    this.workspace = context.workspace;
  }

  pasteItems = pasteItems;
}
