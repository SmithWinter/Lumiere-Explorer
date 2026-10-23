import { AuditService } from "../../../../audit/audit.service";
import { DatabaseService } from "../../../../database/database.service";
import { ZipService } from "../../../zip/zip.service";
import { SearchIndexService } from "../../../search/search-index.service";
import { VersionService } from "../../../versions/version.service";
import type { WikiContext } from "../../../shared/wiki-context";
import type { WikiStorage } from "../../../shared/wiki-storage";
import type { WorkspaceSnapshot } from "../../../shared/workspace-snapshot";
import type { ArchifyFiles } from "../manage/archify-files";
import { deleteFlow } from "./operations/delete-flow";
import { purgeFlow } from "./operations/purge-flow";
import { restoreFlowVersion } from "./operations/restore-flow-version";

export class ArchifyLifecycle {
  readonly database: DatabaseService;
  readonly zipService: ZipService;
  readonly searchIndex: SearchIndexService;
  readonly versionService: VersionService;
  readonly auditService: AuditService;
  readonly storage: WikiStorage;
  readonly workspace: WorkspaceSnapshot;
  readonly archify: ArchifyFiles;

  constructor(context: WikiContext, archify: ArchifyFiles) {
    this.database = context.database;
    this.zipService = context.zipService;
    this.searchIndex = context.searchIndex;
    this.versionService = context.versionService;
    this.auditService = context.auditService;
    this.storage = context.storage;
    this.workspace = context.workspace;
    this.archify = archify;
  }

  deleteFlow = deleteFlow;
  purgeFlow = purgeFlow;
  restoreFlowVersion = restoreFlowVersion;
}
