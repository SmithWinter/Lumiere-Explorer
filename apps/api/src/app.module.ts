import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import path from "node:path";

import { AuthModule } from "./auth/auth.module";
import { AuditModule } from "./audit/audit.module";
import { validateEnvironment } from "./config/app-config";
import { LoggingModule } from "./common/logging.module";
import { repositoryRoot } from "./common/storage-path";
import { HealthModule } from "./health/health.module";
import { UploadsModule } from "./uploads/uploads.module";
import { WikiModule } from "./wiki/wiki.module";

// forRoot() validates asynchronously. Nest only awaits the returned promise inside NestFactory.create(),
// so mark the rejection as observed here; otherwise Node would kill the process with an unhandled
// rejection before bootstrap() could record the failure. NestFactory.create() still rejects with it.
const configModule = ConfigModule.forRoot({
  isGlobal: true,
  validate: validateEnvironment,
  envFilePath: [path.resolve(repositoryRoot(), ".env")],
});
configModule.catch(() => undefined);

@Module({
  imports: [
    configModule,
    LoggingModule,
    AuthModule,
    AuditModule,
    HealthModule,
    UploadsModule,
    WikiModule,
  ],
})
export class AppModule {}
