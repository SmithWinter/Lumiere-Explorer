import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Req, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from "@nestjs/swagger";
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
import { ApiErrorResponses, ApiFileResponse, ApiMultipartBody, ApiSessionAuth } from "../common/api-docs";
import {
  DeleteUserResponseDto,
  ManagedUserResponseDto,
  ManagedUsersResponseDto,
  OkResponseDto,
  OtpRequestResponseDto,
  SessionResponseDto,
  UserResponseDto,
  VerifyOtpResponseDto,
} from "./dto/auth-response.dto";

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

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly auditService: AuditService,
  ) {}

  @Post("request-otp")
  @ApiCreatedResponse({ type: OtpRequestResponseDto })
  @ApiErrorResponses(400, 403, 429, 503)
  async requestOtp(
    @Req() request: Request,
    @Body() body: RequestOtpDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<OtpRequestResponseDto> {
    try {
      return await this.authService.requestOtp(body.email, request.ip || "unknown");
    } catch (error) {
      setRetryAfterHeader(response, error);
      throw error;
    }
  }

  @Post("verify-otp")
  @ApiCreatedResponse({ type: VerifyOtpResponseDto, description: "Sets the session cookie." })
  @ApiErrorResponses(400, 429)
  async verifyOtp(
    @Req() request: Request,
    @Body() body: VerifyOtpDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<VerifyOtpResponseDto> {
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
  @ApiOkResponse({ type: SessionResponseDto })
  session(@Req() request: Request): SessionResponseDto {
    return { user: this.authService.getUserForSessionToken(sessionTokenFromRequest(request)) };
  }

  @Post("logout")
  @ApiCreatedResponse({ type: OkResponseDto, description: "Clears the session cookie." })
  logout(@Req() request: Request, @Res({ passthrough: true }) response: Response): OkResponseDto {
    this.authService.revokeSession(sessionTokenFromRequest(request));
    response.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions());
    return { ok: true };
  }

  @Patch("profile")
  @UseGuards(AuthGuard)
  @ApiSessionAuth()
  @ApiMultipartBody(UpdateProfileDto, "avatar")
  @ApiOkResponse({ type: UserResponseDto })
  @ApiErrorResponses(400)
  @UseInterceptors(FileInterceptor("avatar", {
    storage: memoryStorage(),
    limits: { fileSize: MAX_PROFILE_AVATAR_BYTES },
  }))
  updateProfile(
    @CurrentUser() currentUser: AuthUser,
    @Body() body: UpdateProfileDto,
    @UploadedFile() avatar: Express.Multer.File | undefined,
  ): UserResponseDto {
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
  @ApiSessionAuth()
  @ApiFileResponse("image/*", "The current user's avatar image.")
  @ApiErrorResponses(404)
  getProfileAvatar(@CurrentUser() currentUser: AuthUser, @Res({ passthrough: true }) response: Response) {
    const avatar = this.authService.getProfileAvatar(currentUser.id);
    response.setHeader("Content-Type", avatar.mimeType);
    response.setHeader("Content-Length", String(avatar.buffer.byteLength));
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(avatar.buffer);
  }

  @Get("users")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiSessionAuth({ admin: true })
  @ApiOkResponse({ type: ManagedUsersResponseDto })
  listUsers(): ManagedUsersResponseDto {
    return { users: this.authService.listManagedUsers() };
  }

  @Post("users")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiSessionAuth({ admin: true })
  @ApiCreatedResponse({ type: ManagedUserResponseDto })
  @ApiErrorResponses(400)
  createUser(@CurrentUser() currentUser: AuthUser, @Body() body: CreateManagedUserDto): ManagedUserResponseDto {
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
  @ApiSessionAuth({ admin: true })
  @ApiOkResponse({ type: ManagedUserResponseDto })
  @ApiErrorResponses(400)
  updateUser(
    @CurrentUser() currentUser: AuthUser,
    @Param("id") id: string,
    @Body() body: UpdateManagedUserDto,
  ): ManagedUserResponseDto {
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
  @ApiSessionAuth({ admin: true })
  @ApiOkResponse({ type: DeleteUserResponseDto })
  @ApiErrorResponses(400)
  deleteUser(@CurrentUser() currentUser: AuthUser, @Param("id") id: string): DeleteUserResponseDto {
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
