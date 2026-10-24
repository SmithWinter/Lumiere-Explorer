import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from "@nestjs/swagger";

import { SESSION_SECURITY_SCHEME } from "../common/api-docs";
import { SESSION_COOKIE_NAME } from "../auth/auth.guard";
import { appConfig } from "../config/app-config";

/** Where the interactive documentation is served, outside the global `api` prefix. */
export const API_DOCS_PATH = "api/docs";
export const API_DOCS_JSON_PATH = "api/docs-json";

/**
 * Builds the OpenAPI document from the routes of an initialised app. The global prefix must already be
 * set, so the document lists the paths exactly as clients call them.
 */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("Lumiere Explorer API")
    .setDescription("HTTP API of the Lumiere Explorer wiki backend. Every failure answers with { message, code? }.")
    .setVersion("1")
    .addCookieAuth(SESSION_COOKIE_NAME, undefined, SESSION_SECURITY_SCHEME)
    .build();
  return SwaggerModule.createDocument(app, config);
}

/**
 * Serves Swagger UI and the JSON document, except in production, where the API surface is not advertised.
 * Returns whether the documentation was mounted.
 */
export function mountApiDocs(app: INestApplication, env: NodeJS.ProcessEnv = process.env): boolean {
  if (appConfig(env).isProduction) {
    return false;
  }
  SwaggerModule.setup(API_DOCS_PATH, app, buildOpenApiDocument(app), { jsonDocumentUrl: API_DOCS_JSON_PATH });
  return true;
}
