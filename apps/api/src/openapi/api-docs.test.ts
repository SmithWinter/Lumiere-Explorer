import { Controller, Get, Module, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";

import { mountApiDocs } from "./api-docs";

@Controller("ping")
class PingController {
  @Get()
  ping() {
    return { ok: true };
  }
}

@Module({ controllers: [PingController] })
class PingModule {}

async function startApp(env: NodeJS.ProcessEnv) {
  const app = await NestFactory.create(PingModule, { logger: false });
  app.setGlobalPrefix("api");
  const mounted = mountApiDocs(app, env);
  await app.listen(0, "127.0.0.1");
  const { port } = app.getHttpServer().address() as AddressInfo;
  return { app, mounted, baseUrl: `http://127.0.0.1:${port}` };
}

describe("API documentation", () => {
  const apps: INestApplication[] = [];
  let production: Awaited<ReturnType<typeof startApp>>;
  let development: Awaited<ReturnType<typeof startApp>>;

  before(async () => {
    production = await startApp({ NODE_ENV: "production" });
    development = await startApp({ NODE_ENV: "development" });
    apps.push(production.app, development.app);
  });

  after(async () => {
    await Promise.all(apps.map((app) => app.close()));
  });

  test("production does not expose the interface or the JSON document", async () => {
    assert.equal(production.mounted, false);
    assert.equal((await fetch(`${production.baseUrl}/api/docs`)).status, 404);
    assert.equal((await fetch(`${production.baseUrl}/api/docs-json`)).status, 404);
  });

  test("production still serves the API itself", async () => {
    assert.equal((await fetch(`${production.baseUrl}/api/ping`)).status, 200);
  });

  test("development serves the interface and a document that lists the routes under the api prefix", async () => {
    assert.equal(development.mounted, true);
    assert.equal((await fetch(`${development.baseUrl}/api/docs`)).status, 200);
    const response = await fetch(`${development.baseUrl}/api/docs-json`);
    assert.equal(response.status, 200);
    const document = await response.json() as { openapi: string; paths: Record<string, unknown> };
    assert.match(document.openapi, /^3\./);
    assert.ok("/api/ping" in document.paths);
  });
});
