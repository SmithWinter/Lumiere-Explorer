import { AuditService } from "../../audit/audit.service";
import { DatabaseService } from "../../database/database.service";
import { SearchIndexService } from "../search/search-index.service";
import type { WikiContext } from "../shared/wiki-context";
import type { WorkspaceSnapshot } from "../shared/workspace-snapshot";
import { createCategory } from "./operations/create-category";
import { assertCategoryExists } from "./operations/assert-category-exists";
import { findUploadConflictAtPath } from "./operations/find-upload-conflict-at-path";
import { findUploadConflict } from "./operations/find-upload-conflict";
import { ensureCategoryPath } from "./operations/ensure-category-path";
import { updateCategory } from "./operations/update-category";
import { deleteCategory } from "./operations/delete-category";

export class FolderDomain {
  readonly database: DatabaseService;
  readonly searchIndex: SearchIndexService;
  readonly auditService: AuditService;
  readonly workspace: WorkspaceSnapshot;

  constructor(context: WikiContext) {
    this.database = context.database;
    this.searchIndex = context.searchIndex;
    this.auditService = context.auditService;
    this.workspace = context.workspace;
  }

  createCategory = createCategory;
  assertCategoryExists = assertCategoryExists;
  findUploadConflictAtPath = findUploadConflictAtPath;
  findUploadConflict = findUploadConflict;
  ensureCategoryPath = ensureCategoryPath;
  updateCategory = updateCategory;
  deleteCategory = deleteCategory;
}
