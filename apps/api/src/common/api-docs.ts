import { applyDecorators } from "@nestjs/common";
import {
  ApiBody,
  ApiCookieAuth,
  ApiConsumes,
  ApiExtraModels,
  ApiOkResponse,
  ApiResponse,
  getSchemaPath,
} from "@nestjs/swagger";

import { ErrorResponseDto } from "./error-response.dto";

/** Name of the cookie security scheme; the document builder registers the same name. */
export const SESSION_SECURITY_SCHEME = "session";

/** Marks a route (or controller) as requiring the session cookie, and documents the failures the guards produce. */
export function ApiSessionAuth(options: { admin?: boolean } = {}) {
  return applyDecorators(
    ApiCookieAuth(SESSION_SECURITY_SCHEME),
    ApiResponse({ status: 401, description: "No valid session.", type: ErrorResponseDto }),
    ...(options.admin ? [ApiResponse({ status: 403, description: "Administrator role required.", type: ErrorResponseDto })] : []),
  );
}

/** Documents the shared error body for the listed statuses. */
export function ApiErrorResponses(...statuses: number[]) {
  return applyDecorators(
    ...statuses.map((status) => ApiResponse({ status, description: "Request failed.", type: ErrorResponseDto })),
  );
}

/** A response that streams a file instead of JSON. */
export function ApiFileResponse(mimeType: string, description: string) {
  return ApiOkResponse({
    description,
    content: { [mimeType]: { schema: { type: "string", format: "binary" } } },
  });
}

/**
 * A multipart/form-data body: the DTO's fields plus one binary file field. With `json`, the route also
 * accepts the same fields as JSON, which is how clients finish a resumable upload (`uploadId` instead of
 * a file); OpenAPI cannot give each media type its own schema here, so the JSON form lists the optional
 * file field too.
 */
export function ApiMultipartBody(dto: new () => object, fileField: string, options: { fileRequired?: boolean; json?: boolean } = {}) {
  return applyDecorators(
    ApiConsumes(...(options.json ? ["application/json", "multipart/form-data"] : ["multipart/form-data"])),
    ApiExtraModels(dto),
    ApiBody({
      schema: {
        allOf: [
          { $ref: getSchemaPath(dto) },
          {
            type: "object",
            properties: { [fileField]: { type: "string", format: "binary" } },
            ...(options.fileRequired ? { required: [fileField] } : {}),
          },
        ],
      },
    }),
  );
}
