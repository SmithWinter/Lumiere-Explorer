import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { AuditModule } from "../audit/audit.module";
import { ExpensiveOperationGate } from "../common/expensive-operation-gate";
import { DatabaseModule } from "../database/database.module";
import { BackupService } from "../database/backup.service";
import { WikiController } from "./wiki.controller";
import { WikiService } from "./wiki.service";
import { ZipService } from "./zip.service";
import { FolderUploadController } from "./folder-upload.controller";
import { FolderUploadService } from "./folder-upload.service";
import { SearchIndexService } from "./search-index.service";
import { VersionService } from "./version.service";

@Module({
  imports: [AuthModule, AuditModule, DatabaseModule],
  controllers: [WikiController, FolderUploadController],
  providers: [ExpensiveOperationGate, WikiService, ZipService, BackupService, FolderUploadService, SearchIndexService, VersionService],
})
export class WikiModule {}
