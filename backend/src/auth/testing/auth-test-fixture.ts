import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { HttpException } from "@nestjs/common";
import { DatabaseService } from "../../database/database.service";
import { users } from "../../database/schema";
import type { OtpMailerService } from "../otp-mailer.service";
import { AuthService } from "../auth.service";
import { OtpRateLimiter, type OtpRateLimitSettings } from "../otp-rate-limiter";

export const KNOWN_EMAIL = "known-member@example.test";

export const ENV_KEYS = [
  "NODE_ENV",
  "WIKIEXPLORER_AUTH_SECRET",
  "WIKIEXPLORER_DATA_DIR",
  "WIKIEXPLORER_ADMIN_EMAILS",
  "WIKIEXPLORER_EXPOSE_DEV_OTP",
] as const;

export function withEnvironment(values: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>>) {
  const previous = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) {
    const value = values[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  return () => {
    for (const key of ENV_KEYS) {
      const value = previous[key];
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  };
}

export function createFixture(
  nodeEnvironment: "development" | "production",
  exposeDevOtp: string,
  rateLimitOverrides: Partial<OtpRateLimitSettings> = {},
) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "lumiere-auth-service-"));
  const restoreEnvironment = withEnvironment({
    NODE_ENV: nodeEnvironment,
    WIKIEXPLORER_AUTH_SECRET: "test-auth-secret",
    WIKIEXPLORER_DATA_DIR: directory,
    WIKIEXPLORER_ADMIN_EMAILS: "",
    WIKIEXPLORER_EXPOSE_DEV_OTP: exposeDevOtp,
  });
  const database = new DatabaseService();
  database.onModuleInit();
  database.orm.insert(users).values({
    id: "known-user",
    email: KNOWN_EMAIL,
    role: "member",
    isActive: true,
    createdAt: new Date().toISOString(),
    lastLoginAt: "",
  }).run();

  const sentCodes: string[] = [];
  const mailer = {
    send: async (_email: string, code: string) => {
      sentCodes.push(code);
      return "console" as const;
    },
  } as unknown as OtpMailerService;
  const service = new AuthService(
    database,
    mailer,
    new OtpRateLimiter({
      windowMs: 15 * 60 * 1000,
      requestEmailLimit: 10,
      requestAddressLimit: 100,
      verifyAddressEmailLimit: 100,
      maxBuckets: 1000,
      ...rateLimitOverrides,
    }),
  );

  return {
    service,
    database,
    sentCodes,
    close() {
      database.onModuleDestroy();
      restoreEnvironment();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

export async function captureHttpFailure(action: () => Promise<unknown>) {
  try {
    await action();
    assert.fail("Expected the request to fail");
  } catch (error) {
    if (!(error instanceof HttpException)) {
      throw error;
    }
    return { status: error.getStatus(), message: error.message };
  }
}
