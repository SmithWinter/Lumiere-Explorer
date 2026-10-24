import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { firstValueFrom, of, throwError } from "rxjs";

import { RequestLogInterceptor, shouldSkipRequestLog } from "./request-log.interceptor";

type Logged = { event: string; fields: Record<string, unknown> };

function setup(method: string, path: string) {
  const logged: Logged[] = [];
  const logger = { logEvent: (event: string, fields: Record<string, unknown>) => void logged.push({ event, fields }) };
  const request = { method, path, user: { id: "user-1", role: "admin" } };
  const response = Object.assign(new EventEmitter(), { statusCode: 200 });
  const context = {
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
  } as unknown as ExecutionContext;
  const interceptor = new RequestLogInterceptor(logger as never);
  return { logged, response, context, interceptor };
}

test("logs once with the final status after the response finishes", async () => {
  const { logged, response, context, interceptor } = setup("GET", "/api/wiki/documents/1/content");
  await firstValueFrom(interceptor.intercept(context, { handle: () => of(undefined) } as CallHandler));
  assert.equal(logged.length, 0);
  response.statusCode = 206;
  response.emit("finish");
  response.emit("close");
  assert.equal(logged.length, 1);
  assert.equal(logged[0]?.event, "http_request");
  assert.equal(logged[0]?.fields.status, 206);
  assert.equal(logged[0]?.fields.path, "/api/wiki/documents/1/content");
});

test("does not duplicate the exception filter when the handler throws", async () => {
  const { logged, response, context, interceptor } = setup("GET", "/api/wiki/documents/1/content");
  await assert.rejects(
    firstValueFrom(interceptor.intercept(context, { handle: () => throwError(() => new Error("boom")) } as CallHandler)),
  );
  response.emit("close");
  assert.equal(logged.length, 0);
});

test("skips chunked upload PUT and PATCH requests only", async () => {
  assert.equal(shouldSkipRequestLog("PUT", "/api/uploads/abc"), true);
  assert.equal(shouldSkipRequestLog("PATCH", "/api/uploads/abc/chunk"), true);
  assert.equal(shouldSkipRequestLog("POST", "/api/uploads"), false);
  assert.equal(shouldSkipRequestLog("GET", "/api/uploads/abc"), false);
  assert.equal(shouldSkipRequestLog("PUT", "/api/wiki/flows/abc"), false);

  const { logged, response, context, interceptor } = setup("PUT", "/api/uploads/abc");
  await firstValueFrom(interceptor.intercept(context, { handle: () => of(undefined) } as CallHandler));
  response.emit("finish");
  assert.equal(logged.length, 0);
});
