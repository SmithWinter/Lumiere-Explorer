import { Global, Module } from "@nestjs/common";

import { FileLoggerService } from "./file-logger.service";
import { RequestLogInterceptor } from "./request-log.interceptor";
import { RequestLogExceptionFilter } from "./request-log-exception.filter";

@Global()
@Module({
  providers: [FileLoggerService, RequestLogInterceptor, RequestLogExceptionFilter],
  exports: [FileLoggerService, RequestLogInterceptor, RequestLogExceptionFilter],
})
export class LoggingModule {}
