import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import type { OpenAPIObject } from "@nestjs/swagger";

import { AppModule } from "../app.module";
import { buildOpenApiDocument } from "./api-docs";

/**
 * Boots the whole application without listening, reads the OpenAPI document off its routes and shuts it
 * down again. The caller decides where the data directory lives, because booting creates the database there.
 */
export async function generateOpenApiDocument(): Promise<OpenAPIObject> {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  try {
    app.setGlobalPrefix("api");
    await app.init();
    return buildOpenApiDocument(app);
  } finally {
    await app.close();
  }
}
