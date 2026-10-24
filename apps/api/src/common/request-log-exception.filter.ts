import { Catch, HttpException, Injectable, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import type { Request, Response } from "express";

import type { AuthUser } from "./types";
import { FileLoggerService } from "./file-logger.service";
import { requestPath } from "./request-log.interceptor";

type AuthenticatedRequest = Request & { user?: AuthUser };

function exceptionStatus(exception: unknown, response: Response) {
  if (exception instanceof HttpException) {
    return exception.getStatus();
  }
  if (typeof exception === "object" && exception !== null && "status" in exception && typeof exception.status === "number") {
    return exception.status;
  }
  return response.statusCode >= 400 ? response.statusCode : 500;
}

@Catch()
@Injectable()
export class RequestLogExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: FileLoggerService) {
    super();
  }

  catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() === "http") {
      const http = host.switchToHttp();
      const request = http.getRequest<AuthenticatedRequest>();
      const response = http.getResponse<Response>();
      this.logger.logEvent(
        "http_request_error",
        {
          actorId: request.user?.id,
          actorRole: request.user?.role,
          errorType: exception instanceof Error ? exception.name : typeof exception,
          method: request.method,
          path: requestPath(request),
          status: exceptionStatus(exception, response),
        },
        "HTTP",
        "error",
      );
    }

    super.catch(exception, host);
  }
}
