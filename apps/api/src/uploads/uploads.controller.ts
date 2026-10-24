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
import { ApiBody, ApiConsumes, ApiCreatedResponse, ApiHeader, ApiNoContentResponse, ApiOkResponse, ApiParam, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";

import { AdminGuard } from "../auth/admin.guard";
import { AuthGuard } from "../auth/auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthUser } from "../common/types";
import { ApiErrorResponses, ApiSessionAuth } from "../common/api-docs";
import { ErrorResponseDto } from "../common/error-response.dto";
import { CreateUploadDto } from "./create-upload.dto";
import { UploadAdmissionException } from "./upload-admission.service";
import { UploadClientAbortedError, UploadOffsetConflictException, UploadSessionsService } from "./upload-sessions.service";
import { UploadSessionDto } from "./upload-session-response.dto";

const UPLOAD_OFFSET_HEADERS = {
  "Upload-Offset": { description: "Bytes of the upload stored so far.", schema: { type: "integer", minimum: 0 } },
  "Cache-Control": { schema: { type: "string", example: "no-store" } },
} as const;

/**
 * Resumable uploads: the client creates a session, sends chunks with PUT, asks
 * HEAD where to resume, and hands the finished upload to a business route by id.
 */
@ApiTags("uploads")
@ApiSessionAuth({ admin: true })
@Controller("uploads")
@UseGuards(AuthGuard, AdminGuard)
export class UploadsController {
  constructor(private readonly sessions: UploadSessionsService) {}

  @Post()
  @ApiCreatedResponse({ type: UploadSessionDto })
  @ApiErrorResponses(400, 413, 429, 503, 507)
  async create(@CurrentUser() user: AuthUser, @Body() body: CreateUploadDto, @Res({ passthrough: true }) response: Response): Promise<UploadSessionDto> {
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
  @ApiOkResponse({
    description: "Where to resume. The body is empty; the state is in the headers.",
    headers: {
      ...UPLOAD_OFFSET_HEADERS,
      "Upload-Length": { description: "Declared total size of the upload in bytes.", schema: { type: "integer", minimum: 0 } },
    },
  })
  @ApiErrorResponses(404)
  async offset(@CurrentUser() user: AuthUser, @Param("id") id: string, @Res({ passthrough: true }) response: Response) {
    const { offset, length } = await this.sessions.describe(user, id);
    response.setHeader("Upload-Offset", String(offset));
    response.setHeader("Upload-Length", String(length));
    response.setHeader("Cache-Control", "no-store");
  }

  @Get(":id")
  @ApiParam({ name: "id" })
  @ApiResponse({ status: 405, description: "Uploads are read with HEAD.", type: ErrorResponseDto })
  notAllowed(@Res({ passthrough: true }) response: Response) {
    response.setHeader("Allow", "HEAD, PUT, POST");
    throw new HttpException({ message: "Phương thức không được hỗ trợ cho upload." }, HttpStatus.METHOD_NOT_ALLOWED);
  }

  @Put(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiConsumes("application/offset+octet-stream")
  @ApiHeader({ name: "Upload-Offset", required: true, description: "Offset of the first byte of this chunk; it must equal the bytes already stored." })
  @ApiBody({
    description: "One chunk of the file.",
    required: true,
    schema: { type: "string", format: "binary" },
  })
  @ApiNoContentResponse({
    description: "Chunk stored.",
    headers: UPLOAD_OFFSET_HEADERS,
  })
  @ApiResponse({
    status: 409,
    description: "The claimed offset does not match the stored bytes; Upload-Offset carries the right one.",
    headers: UPLOAD_OFFSET_HEADERS,
    type: ErrorResponseDto,
  })
  @ApiErrorResponses(400, 404, 413, 415, 429, 503, 507)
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
  @ApiNoContentResponse({ description: "Upload discarded." })
  @ApiErrorResponses(404)
  async release(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.sessions.release(user, id);
  }
}
