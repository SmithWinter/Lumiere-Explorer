import "reflect-metadata";

import { BadRequestException, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { ValidationError } from "class-validator";
import type { Server } from "node:http";
import type { NextFunction, Request, Response } from "express";

import { AppModule } from "./app.module";
import { FileLoggerService } from "./common/file-logger.service";
import { assertProductionDevOtpDisabled, parseTrustedProxyHops } from "./common/proxy-settings";
import { RequestLogInterceptor } from "./common/request-log.interceptor";
import { RequestLogExceptionFilter } from "./common/request-log-exception.filter";
import { clearStagedUploads } from "./common/staged-upload";

function validationErrorMessage(errors: ValidationError[]) {
  const firstError = errors.find((error) => Object.keys(error.constraints ?? {}).length > 0);
  const firstConstraintMessage = firstError ? Object.values(firstError.constraints ?? {})[0] : undefined;
  const property = firstError?.property;

  if (typeof firstConstraintMessage === "string" && /[À-ỹĐđ]/.test(firstConstraintMessage)) {
    return firstConstraintMessage;
  }

  if (property === "email") {
    return "Vui lòng nhập email hợp lệ (ví dụ: you@company.com).";
  }
  if (property === "code") {
    return "Mã OTP phải gồm 6 ký tự chữ và số.";
  }

  return "Dữ liệu gửi lên không hợp lệ.";
}

async function bootstrap() {
  assertProductionDevOtpDisabled();
  const app = await NestFactory.create(AppModule, { logger: false });
  const fileLogger = app.get(FileLoggerService);
  await fileLogger.initialize();
  app.useLogger(fileLogger);
  app.useGlobalInterceptors(app.get(RequestLogInterceptor));
  app.useGlobalFilters(app.get(RequestLogExceptionFilter));
  app.setGlobalPrefix("api");
  app.getHttpAdapter().getInstance().set("trust proxy", parseTrustedProxyHops(process.env.WIKIEXPLORER_TRUST_PROXY_HOPS));
  app.enableCors({
    origin: (process.env.WIKIEXPLORER_FRONTEND_ORIGIN ?? "http://localhost:3000")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    credentials: true,
    exposedHeaders: [
      "Accept-Ranges",
      "Content-Disposition",
      "Content-Length",
      "Content-Range",
      "Content-Type",
      "Retry-After",
      "Upload-Length",
      "Upload-Offset",
    ],
  });
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.removeHeader("X-Powered-By");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => new BadRequestException(validationErrorMessage(errors)),
  }));
  app.enableShutdownHooks();
  await clearStagedUploads();
  const port = Number(process.env.WIKIEXPLORER_BACKEND_PORT ?? 4000);
  await app.listen(port);
  // Resumable uploads reuse connections for many short requests. Keep-alive must outlast the reverse
  // proxy idle timeout, and the headers timeout must stay above it, or the proxy sees spurious resets.
  const server = app.getHttpServer() as Server;
  server.keepAliveTimeout = 95_000;
  server.headersTimeout = 100_000;
  fileLogger.logEvent("backend_started", { port }, "Bootstrap");
  await fileLogger.flush();
}

async function recordBootstrapFailure(error: unknown) {
  const fileLogger = new FileLoggerService();
  try {
    await fileLogger.initialize();
    fileLogger.logEvent(
      "backend_bootstrap_failed",
      {
        errorType: error instanceof Error ? error.name : typeof error,
        message: error instanceof Error ? error.message : error,
      },
      "Bootstrap",
      "error",
    );
    await fileLogger.flush();
  } catch {
    // There is intentionally no console fallback: application logs are file-only.
  }
}

void bootstrap().catch((error: unknown) => {
  void recordBootstrapFailure(error).finally(() => {
    process.exitCode = 1;
  });
});
