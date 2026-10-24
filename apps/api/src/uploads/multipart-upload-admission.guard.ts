import { CanActivate, ExecutionContext, Injectable, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";

import type { AuthUser } from "../common/types";
import { UploadAdmissionException, UploadAdmissionService } from "./upload-admission.service";
import { uploadSizeLimit, type UploadKind } from "./upload-policy";

const UPLOAD_ADMISSION_KIND = "upload-admission-kind";
/** Multipart framing (boundaries, field headers, small text fields) adds a little to the declared Content-Length. */
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;

/** Declares which upload kind a multipart route accepts, for {@link MultipartUploadAdmissionGuard}. */
export const UploadAdmission = (kind: UploadKind) => SetMetadata(UPLOAD_ADMISSION_KIND, kind);

/**
 * Applies the same admission rules as chunked uploads to single-request
 * multipart uploads. It runs before multer, so a rejected upload is refused
 * from the Content-Length header without reading the body.
 */
@Injectable()
export class MultipartUploadAdmissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly admission: UploadAdmissionService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    const request = http.getRequest<Request & { user?: AuthUser }>();
    if (!request.is("multipart/form-data")) {
      return true;
    }
    const kind = this.reflector.get<UploadKind | undefined>(UPLOAD_ADMISSION_KIND, context.getHandler());
    if (!kind || !request.user) {
      return true;
    }

    const response = http.getResponse<Response>();
    const declaredLength = /^\d{1,16}$/.test(request.headers["content-length"] ?? "")
      ? Number(request.headers["content-length"])
      : undefined;
    try {
      const ticket = await this.admission.admit({
        key: `multipart-${randomUUID()}`,
        ownerId: request.user.id,
        kind,
        // Without a Content-Length the size is unknown, so reserve the most this kind may use.
        sizeBytes: declaredLength ?? uploadSizeLimit(kind) + MULTIPART_OVERHEAD_BYTES,
        overheadBytes: MULTIPART_OVERHEAD_BYTES,
        pinned: true,
      });
      response.once("close", () => ticket.release());
    } catch (error) {
      if (error instanceof UploadAdmissionException) {
        error.applyHeaders(response);
        // Stop the client from sending the rest of a body that has been refused.
        response.setHeader("Connection", "close");
      }
      throw error;
    }
    return true;
  }
}
