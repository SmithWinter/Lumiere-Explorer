import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { Request, Response } from "express";

import { AdminGuard } from "./admin.guard";
import { AuthGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import { CurrentUser } from "./current-user.decorator";
import { CreateManagedUserDto } from "./dto/create-managed-user.dto";
import { RequestOtpDto } from "./dto/request-otp.dto";
import { UpdateManagedUserDto } from "./dto/update-managed-user.dto";
import { VerifyOtpDto } from "./dto/verify-otp.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { SESSION_COOKIE_NAME, sessionTokenFromRequest } from "./auth.guard";
import { OtpRateLimitException } from "./otp-rate-limiter";
import { MAX_PROFILE_AVATAR_BYTES } from "./auth.constants";
import type { AuthUser } from "../common/types";
import { AuditService } from "../audit/audit.service";
import { appConfig } from "../config/app-config";

function sessionCookieOptions(maxAge?: number) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: appConfig().isProduction,
    path: "/",
    ...(maxAge === undefined ? {} : { maxAge: maxAge * 1000 }),
  };
}

function setRetryAfterHeader(response: Response, error: unknown) {
  if (error instanceof OtpRateLimitException) {
    response.setHeader("Retry-After", String(error.retryAfterSeconds));
  }
}

@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly auditService: AuditService,
  ) {}

  @Post("request-otp")
  async requestOtp(
    @Req() request: Request,
    @Body() body: RequestOtpDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      return await this.authService.requestOtp(body.email, request.ip || "unknown");
    } catch (error) {
      setRetryAfterHeader(response, error);
      throw error;
    }
  }

  @Post("verify-otp")
  async verifyOtp(
    @Req() request: Request,
    @Body() body: VerifyOtpDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      const result = await this.authService.verifyOtp(body.email, body.code, request.ip || "unknown");
      response.cookie(SESSION_COOKIE_NAME, result.sessionToken, sessionCookieOptions(result.maxAge));
      return { ok: true, user: result.user };
    } catch (error) {
      setRetryAfterHeader(response, error);
      throw error;
    }
  }

  @Get("session")
  session(@Req() request: Request) {
    return { user: this.authService.getUserForSessionToken(sessionTokenFromRequest(request)) };
  }

  @Post("logout")
  logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    this.authService.revokeSession(sessionTokenFromRequest(request));
    response.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions());
    return { ok: true };
  }

  @Patch("profile")
  @UseGuards(AuthGuard)
  @UseInterceptors(FileInterceptor("avatar", {
    storage: memoryStorage(),
    limits: { fileSize: MAX_PROFILE_AVATAR_BYTES },
  }))
  updateProfile(
    @CurrentUser() currentUser: AuthUser,
    @Body() body: UpdateProfileDto,
    @UploadedFile() avatar: Express.Multer.File | undefined,
  ) {
    const user = this.authService.updateProfile(currentUser.id, {
      displayName: body.displayName,
      department: body.department,
      jobTitle: body.jobTitle,
      avatar,
    });
    this.auditService.record({
      actorId: currentUser.id,
      action: "user.profile_updated",
      entityKind: "user",
      entityId: currentUser.id,
      metadata: {
        displayNameChanged: body.displayName !== undefined,
        departmentChanged: body.department !== undefined,
        jobTitleChanged: body.jobTitle !== undefined,
        avatarChanged: Boolean(avatar),
      },
    });
    return { user };
  }

  @Get("profile/avatar")
  @UseGuards(AuthGuard)
  getProfileAvatar(@CurrentUser() currentUser: AuthUser, @Res({ passthrough: true }) response: Response) {
    const avatar = this.authService.getProfileAvatar(currentUser.id);
    response.setHeader("Content-Type", avatar.mimeType);
    response.setHeader("Content-Length", String(avatar.buffer.byteLength));
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(avatar.buffer);
  }

  @Get("users")
  @UseGuards(AuthGuard, AdminGuard)
  listUsers() {
    return { users: this.authService.listManagedUsers() };
  }

  @Post("users")
  @UseGuards(AuthGuard, AdminGuard)
  createUser(@CurrentUser() currentUser: AuthUser, @Body() body: CreateManagedUserDto) {
    const user = this.authService.createManagedUser(body.email, body.role ?? "member");
    this.auditService.record({
      actorId: currentUser.id,
      action: "user.created",
      entityKind: "user",
      entityId: user.id,
      metadata: { role: user.role },
    });
    return { user };
  }

  @Patch("users/:id")
  @UseGuards(AuthGuard, AdminGuard)
  updateUser(
    @CurrentUser() currentUser: AuthUser,
    @Param("id") id: string,
    @Body() body: UpdateManagedUserDto,
  ) {
    if (body.role !== undefined) {
      const user = this.authService.setManagedUserRole(currentUser.id, id, body.role);
      this.auditService.record({
        actorId: currentUser.id,
        action: "user.role_changed",
        entityKind: "user",
        entityId: id,
        metadata: { role: body.role },
      });
      return { user };
    }
    throw new BadRequestException("Chưa có thay đổi người dùng.");
  }

  @Delete("users/:id")
  @UseGuards(AuthGuard, AdminGuard)
  deleteUser(@CurrentUser() currentUser: AuthUser, @Param("id") id: string) {
    const deleted = this.authService.deleteManagedUser(currentUser.id, id);
    this.auditService.record({
      actorId: currentUser.id,
      action: "user.deleted",
      entityKind: "user",
      entityId: id,
      metadata: { email: deleted.email, deletedAt: deleted.deletedAt },
    });
    return { deleted: true, userId: deleted.id, email: deleted.email };
  }
}
