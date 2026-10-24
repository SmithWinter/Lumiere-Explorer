import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from "@nestjs/common";
import type { Request, Response } from "express";
import { tap } from "rxjs";

import type { AuthUser } from "./types";
import { FileLoggerService } from "./file-logger.service";

type AuthenticatedRequest = Request & { user?: AuthUser };

export function requestPath(request: Request) {
  return request.path || request.originalUrl?.split("?", 1)[0] || request.url.split("?", 1)[0] || "/";
}

// Chunked upload requests arrive in large numbers; they are tracked by the upload service instead.
const UPLOAD_CHUNK_PATH = /^\/api\/uploads\//;

export function shouldSkipRequestLog(method: string, path: string) {
  return (method === "PUT" || method === "PATCH") && UPLOAD_CHUNK_PATH.test(path);
}

@Injectable()
export class RequestLogInterceptor implements NestInterceptor {
  constructor(private readonly logger: FileLoggerService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const response = http.getResponse<Response>();
    const startedAt = performance.now();
    const path = requestPath(request);
    if (shouldSkipRequestLog(request.method, path)) {
      return next.handle();
    }

    // Handlers that own the response (streamed files) return before the body is sent, so the
    // status is only final once the response finishes or the connection closes.
    let failed = false;
    let logged = false;
    const logOnce = () => {
      if (logged) {
        return;
      }
      logged = true;
      // Thrown exceptions are already recorded by the exception filter.
      if (failed) {
        return;
      }
      this.logger.logEvent("http_request", {
        actorId: request.user?.id,
        actorRole: request.user?.role,
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        method: request.method,
        path,
        status: response.statusCode,
      }, "HTTP");
    };
    response.once("finish", logOnce);
    response.once("close", logOnce);

    return next.handle().pipe(
      tap({
        error: () => {
          failed = true;
        },
      }),
    );
  }
}
