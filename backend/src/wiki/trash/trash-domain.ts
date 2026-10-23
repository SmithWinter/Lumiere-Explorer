import { AuditService } from "../../audit/audit.service";
import { DatabaseService } from "../../database/database.service";
import { SearchIndexService } from "../search/search-index.service";
import type { WikiContext } from "../shared/wiki-context";
import type { WorkspaceSnapshot } from "../shared/workspace-snapshot";
import type { FileDomain } from "../files/file-domain";
import { getTrash } from "./operations/get-trash";
import { restoreTrashItem } from "./operations/restore-trash-item";
import { purgeTrashItem } from "./operations/purge-trash-item";
import { emptyTrash } from "./operations/empty-trash";
import { purgeCategory } from "./operations/purge-category";

export class TrashDomain {
  readonly database: DatabaseService;
  readonly searchIndex: SearchIndexService;
  readonly auditService: AuditService;
  readonly workspace: WorkspaceSnapshot;
  readonly files: FileDomain;

  constructor(context: WikiContext, files: FileDomain) {
    this.database = context.database;
    this.searchIndex = context.searchIndex;
    this.auditService = context.auditService;
    this.workspace = context.workspace;
    this.files = files;
  }

  getTrash = getTrash;
  restoreTrashItem = restoreTrashItem;
  purgeTrashItem = purgeTrashItem;
  emptyTrash = emptyTrash;
  purgeCategory = purgeCategory;
}
