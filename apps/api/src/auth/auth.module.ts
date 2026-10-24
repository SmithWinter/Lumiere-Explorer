import { Module } from "@nestjs/common";

import { DatabaseModule } from "../database/database.module";
import { AdminGuard } from "./admin.guard";
import { AuthController } from "./auth.controller";
import { AuthGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import { OtpMailerService } from "./otp-mailer.service";
import { OtpRateLimiter } from "./otp-rate-limiter";

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthGuard,
    AdminGuard,
    OtpMailerService,
    { provide: OtpRateLimiter, useFactory: () => new OtpRateLimiter() },
  ],
  exports: [AuthService, AuthGuard, AdminGuard],
})
export class AuthModule {}
