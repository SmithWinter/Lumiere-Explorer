import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import path from "node:path";

import { AuthModule } from "./auth/auth.module";
import { AuditModule } from "./audit/audit.module";
import { LoggingModule } from "./common/logging.module";
import { HealthModule } from "./health/health.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        path.resolve(process.cwd(), ".env"),
        path.resolve(process.cwd(), "..", ".env"),
      ],
    }),
    LoggingModule,
    AuthModule,
    AuditModule,
    HealthModule,
  ],
})
export class AppModule {}
