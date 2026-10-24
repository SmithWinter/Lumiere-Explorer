import {
  Body,
  Controller,
  Get,
  Head,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";

import { AdminGuard } from "../auth/admin.guard";
import { AuthGuard } from "../auth/auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthUser } from "../common/types";
import { CreateUploadDto } from "./create-upload.dto";
import { UploadAdmissionException } from "./upload-admission.service";
import { UploadClientAbortedError, UploadOffsetConflictException, UploadSessionsService } from "./upload-sessions.service";

/**
 * Resumable uploads: the client creates a session, sends chunks with PUT, asks
 * HEAD where to resume, and hands the finished upload to a business route by id.
 */
@Controller("uploads")
@UseGuards(AuthGuard, AdminGuard)
export class UploadsController {
  constructor(private readonly sessions: UploadSessionsService) {}

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: CreateUploadDto, @Res({ passthrough: true }) response: Response) {
    try {
      return await this.sessions.create(user, body);
    } catch (error) {
      if (error instanceof UploadAdmissionException) {
        error.applyHeaders(response);
      }
      throw error;
    }
  }

  // HEAD must be declared before GET: Express would otherwise answer HEAD with the GET route.
  @Head(":id")
  @HttpCode(HttpStatus.OK)
  async offset(@CurrentUser() user: AuthUser, @Param("id") id: string, @Res({ passthrough: true }) response: Response) {
    const { offset, length } = await this.sessions.describe(user, id);
    response.setHeader("Upload-Offset", String(offset));
    response.setHeader("Upload-Length", String(length));
    response.setHeader("Cache-Control", "no-store");
  }

  @Get(":id")
  notAllowed(@Res({ passthrough: true }) response: Response) {
    response.setHeader("Allow", "HEAD, PUT, POST");
    throw new HttpException({ message: "Phương thức không được hỗ trợ cho upload." }, HttpStatus.METHOD_NOT_ALLOWED);
  }

  @Put(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async append(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader("Cache-Control", "no-store");
    try {
      const offset = await this.sessions.append(user, id, request);
      response.setHeader("Upload-Offset", String(offset));
    } catch (error) {
      if (error instanceof UploadOffsetConflictException) {
        response.setHeader("Upload-Offset", String(error.offset));
      } else if (error instanceof UploadAdmissionException) {
        error.applyHeaders(response);
      } else if (error instanceof UploadClientAbortedError) {
        // The connection is gone; whatever reached the disk stays for the resume.
        return;
      }
      throw error;
    }
  }

  @Post(":id/release")
  @HttpCode(HttpStatus.NO_CONTENT)
  async release(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.sessions.release(user, id);
  }
}
