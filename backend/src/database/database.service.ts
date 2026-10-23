import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { wikiSchema } from "./schema";
import { onModuleInit } from "./operations/on-module-init";
import { getWorkspaceBackupSnapshot } from "./operations/get-workspace-backup-snapshot";
import { replaceWorkspace } from "./operations/replace-workspace";
import { workspaceMatchesSnapshot } from "./operations/workspace-matches-snapshot";
import { onModuleDestroy } from "./operations/on-module-destroy";
import { migrateFlowCategoryConstraint } from "./operations/migrate-flow-category-constraint";
import { ensureFlowExtractionColumns } from "./operations/ensure-flow-extraction-columns";
import { ensureTrashColumns } from "./operations/ensure-trash-columns";
import { ensureUserAccessColumns } from "./operations/ensure-user-access-columns";
import { ensureUserProfileColumns } from "./operations/ensure-user-profile-columns";
import { ensureUserDeletionColumn } from "./operations/ensure-user-deletion-column";
import { ensureKnowledgeTables } from "./operations/ensure-knowledge-tables";
import { migrateDescriptionFields } from "./operations/migrate-description-fields";
import { migrateDocumentTypeConstraint } from "./operations/migrate-document-type-constraint";
import { hasColumn } from "./operations/has-column";
import { tableExists } from "./operations/table-exists";
import { ensureConfiguredAdmins } from "./operations/ensure-configured-admins";

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  database?: Database.Database;
  ormDatabase?: BetterSQLite3Database<typeof wikiSchema>;
  searchFtsAvailable = false;
  get db(): Database.Database {
    if (!this.database) {
      throw new Error("Cơ sở dữ liệu chưa được khởi tạo.");
    }
    return this.database;
  }
  get orm(): BetterSQLite3Database<typeof wikiSchema> {
    if (!this.ormDatabase) {
      throw new Error("ORM cơ sở dữ liệu chưa được khởi tạo.");
    }
    return this.ormDatabase;
  }
  get isSearchFtsAvailable() {
    return this.searchFtsAvailable;
  }

  onModuleInit = onModuleInit;
  getWorkspaceBackupSnapshot = getWorkspaceBackupSnapshot;
  replaceWorkspace = replaceWorkspace;
  workspaceMatchesSnapshot = workspaceMatchesSnapshot;
  onModuleDestroy = onModuleDestroy;
  migrateFlowCategoryConstraint = migrateFlowCategoryConstraint;
  ensureFlowExtractionColumns = ensureFlowExtractionColumns;
  ensureTrashColumns = ensureTrashColumns;
  ensureUserAccessColumns = ensureUserAccessColumns;
  ensureUserProfileColumns = ensureUserProfileColumns;
  ensureUserDeletionColumn = ensureUserDeletionColumn;
  ensureKnowledgeTables = ensureKnowledgeTables;
  migrateDescriptionFields = migrateDescriptionFields;
  migrateDocumentTypeConstraint = migrateDocumentTypeConstraint;
  hasColumn = hasColumn;
  tableExists = tableExists;
  ensureConfiguredAdmins = ensureConfiguredAdmins;
}
