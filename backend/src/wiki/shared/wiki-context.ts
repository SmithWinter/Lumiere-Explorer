import type { AuditService } from "../../audit/audit.service";
import type { ExpensiveOperationGate } from "../../common/expensive-operation-gate";
import type { DatabaseService } from "../../database/database.service";
import type { SearchIndexService } from "../search/search-index.service";
import type { VersionService } from "../versions/version.service";
import type { ZipService } from "../zip/zip.service";
import type { WikiStorage } from "./wiki-storage";
import type { WorkspaceSnapshot } from "./workspace-snapshot";

/**
 * The collaborators every wiki domain shares. `storage` and `workspace` are
 * created once by WikiService so the Archify operation lock and the workspace
 * cache stay single instances across all domains.
 */
export type WikiContext = {
  database: DatabaseService;
  zipService: ZipService;
  expensiveOperationGate: ExpensiveOperationGate;
  searchIndex: SearchIndexService;
  versionService: VersionService;
  auditService: AuditService;
  storage: WikiStorage;
  workspace: WorkspaceSnapshot;
};
