import assert from "node:assert/strict";
import test from "node:test";

import { ServiceUnavailableException } from "@nestjs/common";

import type { FileLoggerService } from "../common/file-logger.service";
import { OtpMailerService } from "./otp-mailer.service";

const ENV_KEYS = ["NODE_ENV", "WIKIEXPLORER_RESEND_API_KEY", "WIKIEXPLORER_EMAIL_FROM", "WIKIEXPLORER_FRONTEND_ORIGIN"] as const;

function withEnvironment(values: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>>) {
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

function createMailer(events: unknown[]) {
  const logger = {
    logEvent(...args: unknown[]) {
      events.push(args);
    },
  } as unknown as FileLoggerService;
  return new OtpMailerService(logger);
}

test("sends HTML and plain-text payloads to Resend", async () => {
  const restoreEnvironment = withEnvironment({
    NODE_ENV: "production",
    WIKIEXPLORER_RESEND_API_KEY: "test-resend-key",
    WIKIEXPLORER_EMAIL_FROM: "Lumiere Explorer <explorer@example.com>",
    WIKIEXPLORER_FRONTEND_ORIGIN: "https://lumiere.example.com",
  });
  const originalFetch = globalThis.fetch;
  let request: { input: string; init?: RequestInit } | undefined;

  globalThis.fetch = async (input, init) => {
    request = { input: String(input), init };
    return { ok: true } as Response;
  };

  try {
    const result = await createMailer([]).send("member@example.com", "A8K4M2");
    assert.equal(result, "email");
    assert.equal(request?.input, "https://api.resend.com/emails");
    assert.equal(request?.init?.method, "POST");
    assert.equal((request?.init?.headers as Record<string, string>).Authorization, "Bearer test-resend-key");

    const payload = JSON.parse(String(request?.init?.body)) as {
      from: string;
      to: string[];
      subject: string;
      html: string;
      text: string;
    };
    assert.equal(payload.from, "Lumiere Explorer <explorer@example.com>");
    assert.deepEqual(payload.to, ["member@example.com"]);
    assert.equal(payload.subject, "Mã đăng nhập Lumiere Explorer của bạn");
    assert.match(payload.html, /A8K4M2/);
    assert.match(payload.text, /A8K4M2/);
    assert.match(payload.html, /https:\/\/lumiere\.example\.com\/explorer\/login\//);
    assert.doesNotMatch(JSON.stringify(payload), /test-resend-key/);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment();
  }
});

test("fails closed in production when Resend is not configured", async () => {
  const restoreEnvironment = withEnvironment({ NODE_ENV: "production" });
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return { ok: true } as Response;
  };

  try {
    await assert.rejects(
      () => createMailer([]).send("member@example.com", "A8K4M2"),
      (error: unknown) => error instanceof ServiceUnavailableException,
    );
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment();
  }
});

test("keeps the local console fallback in development", async () => {
  const restoreEnvironment = withEnvironment({ NODE_ENV: "development" });
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return { ok: true } as Response;
  };
  const events: unknown[] = [];

  try {
    assert.equal(await createMailer(events).send("member@example.com", "A8K4M2"), "console");
    assert.equal(fetchCalled, false);
    assert.match(JSON.stringify(events), /otp_fallback_selected/);
    assert.doesNotMatch(JSON.stringify(events), /A8K4M2/);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment();
  }
});
