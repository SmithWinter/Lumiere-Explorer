import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { UploadsModule } from "../uploads/uploads.module";
import { ExpensiveOperationGate } from "../common/expensive-operation-gate";
import { DatabaseModule } from "../database/database.module";
import { BackupService } from "../database/backup/backup.service";
import { WikiArchifyController } from "./controllers/wiki-archify.controller";
import { WikiBackupController } from "./controllers/wiki-backup.controller";
import { WikiDocumentsController } from "./controllers/wiki-documents.controller";
import { WikiFoldersController } from "./controllers/wiki-folders.controller";
import { WikiPasteController } from "./controllers/wiki-paste.controller";
import { WikiTrashController } from "./controllers/wiki-trash.controller";
import { WikiWorkspaceController } from "./controllers/wiki-workspace.controller";
import { WikiService } from "./wiki.service";
import { ZipService } from "./zip/zip.service";
import { FolderUploadController } from "./uploads/folder-upload.controller";
import { FolderUploadService } from "./uploads/folder-upload.service";
import { SearchIndexService } from "./search/search-index.service";
import { VersionService } from "./versions/version.service";

@Module({
  imports: [AuthModule, AuditModule, DatabaseModule, UploadsModule],
  controllers: [
    WikiWorkspaceController,
    WikiFoldersController,
    WikiTrashController,
    WikiPasteController,
    WikiBackupController,
    WikiDocumentsController,
    WikiArchifyController,
    FolderUploadController,
  ],
  providers: [ExpensiveOperationGate, WikiService, ZipService, BackupService, FolderUploadService, SearchIndexService, VersionService],
})
export class WikiModule {}
