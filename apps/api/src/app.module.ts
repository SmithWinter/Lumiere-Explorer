import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import path from "node:path";

import { AuthModule } from "./auth/auth.module";
import { AuditModule } from "./audit/audit.module";
import { LoggingModule } from "./common/logging.module";
import { repositoryRoot } from "./common/storage-path";
import { HealthModule } from "./health/health.module";
import { UploadsModule } from "./uploads/uploads.module";
import { WikiModule } from "./wiki/wiki.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [path.resolve(repositoryRoot(), ".env")],
    }),
    LoggingModule,
    AuthModule,
    AuditModule,
    HealthModule,
    UploadsModule,
    WikiModule,
  ],
})
export class AppModule {}
