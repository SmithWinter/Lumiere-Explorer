import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from "@nestjs/common";
import type { Request, Response } from "express";
import { tap } from "rxjs";

import type { AuthUser } from "./types";
import { FileLoggerService } from "./file-logger.service";

type AuthenticatedRequest = Request & { user?: AuthUser };

export function requestPath(request: Request) {
  return request.path || request.originalUrl?.split("?", 1)[0] || request.url.split("?", 1)[0] || "/";
}

@Injectable()
export class RequestLogInterceptor implements NestInterceptor {
  constructor(private readonly logger: FileLoggerService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const response = http.getResponse<Response>();
    const startedAt = performance.now();
    const fields = () => ({
      actorId: request.user?.id,
      actorRole: request.user?.role,
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      method: request.method,
      path: requestPath(request),
      status: response.statusCode,
    });

    return next.handle().pipe(
      tap(() => {
        this.logger.logEvent("http_request", fields(), "HTTP");
      }),
    );
  }
}
