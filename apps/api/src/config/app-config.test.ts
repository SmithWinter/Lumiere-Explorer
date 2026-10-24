import assert from "node:assert/strict";
import { test } from "node:test";

import { appConfig, validateEnvironment } from "./app-config";

const PRODUCTION_BASE = {
  NODE_ENV: "production",
  WIKIEXPLORER_AUTH_SECRET: "a-sufficiently-long-production-secret",
};

function rejection(env: Record<string, string>) {
  try {
    validateEnvironment(env);
  } catch (error) {
    return (error as Error).message;
  }
  assert.fail("expected the environment to be rejected");
}

test("accepts an empty development environment and applies the defaults", () => {
  assert.doesNotThrow(() => validateEnvironment({ NODE_ENV: "development" }));

  const config = appConfig({ NODE_ENV: "development" });
  assert.equal(config.isDevelopment, true);
  assert.equal(config.isProduction, false);
  assert.equal(config.port, 4000);
  assert.equal(config.dataDir, "storage");
  assert.equal(config.frontendOrigin, undefined);
  assert.deepEqual(config.corsOrigins, ["http://localhost:3000"]);
  assert.equal(config.authSecret, undefined);
  assert.equal(config.adminEmails, "");
  assert.equal(config.exposeDevOtp, false);
  assert.equal(config.trustProxyHops, 0);
  assert.deepEqual(config.otp, {
    windowMs: 900_000,
    requestEmailLimit: 3,
    requestAddressLimit: 20,
    verifyAddressEmailLimit: 10,
    maxBuckets: 10_000,
  });
});

test("accepts a complete valid development environment", () => {
  const env = {
    NODE_ENV: "development",
    WIKIEXPLORER_BACKEND_PORT: "4100",
    WIKIEXPLORER_FRONTEND_ORIGIN: "http://localhost:3100, http://127.0.0.1:3100",
    WIKIEXPLORER_DATA_DIR: "./storage",
    WIKIEXPLORER_AUTH_SECRET: "dev",
    WIKIEXPLORER_ADMIN_EMAILS: "admin@lumiere.example.com",
    WIKIEXPLORER_RESEND_API_KEY: "",
    WIKIEXPLORER_EMAIL_FROM: "",
    WIKIEXPLORER_EXPOSE_DEV_OTP: "true",
    WIKIEXPLORER_TRUST_PROXY_HOPS: "1",
    WIKIEXPLORER_OTP_RATE_WINDOW_MS: "60000",
  };
  assert.doesNotThrow(() => validateEnvironment(env));

  const config = appConfig(env);
  assert.equal(config.port, 4100);
  assert.deepEqual(config.corsOrigins, ["http://localhost:3100", "http://127.0.0.1:3100"]);
  assert.equal(config.resendApiKey, undefined);
  assert.equal(config.exposeDevOtp, true);
  assert.equal(config.trustProxyHops, 1);
  assert.equal(config.otp.windowMs, 60_000);
});

test("accepts the production environment used by the Compose deployment", () => {
  assert.doesNotThrow(() => validateEnvironment({
    ...PRODUCTION_BASE,
    WIKIEXPLORER_BACKEND_PORT: "4000",
    WIKIEXPLORER_EXPOSE_DEV_OTP: "false",
    WIKIEXPLORER_TRUST_PROXY_HOPS: "1",
    WIKIEXPLORER_OTP_RATE_WINDOW_MS: "900000",
    WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT: "3",
  }));
});

test("production requires an auth secret", () => {
  assert.match(rejection({ NODE_ENV: "production" }), /WIKIEXPLORER_AUTH_SECRET is required in production/);
  assert.match(rejection({ NODE_ENV: "production", WIKIEXPLORER_AUTH_SECRET: "   " }), /WIKIEXPLORER_AUTH_SECRET is required in production/);
  assert.match(
    rejection({ NODE_ENV: "production", WIKIEXPLORER_AUTH_SECRET: "   " }),
    /WIKIEXPLORER_AUTH_SECRET/,
  );
});

test("production does not require the mail settings at boot", () => {
  assert.doesNotThrow(() => validateEnvironment(PRODUCTION_BASE));
});

test("production rejects development OTP exposure", () => {
  assert.match(
    rejection({ ...PRODUCTION_BASE, WIKIEXPLORER_EXPOSE_DEV_OTP: "true" }),
    /WIKIEXPLORER_EXPOSE_DEV_OTP must be false or unset in production/,
  );
  assert.match(
    rejection({ ...PRODUCTION_BASE, WIKIEXPLORER_EXPOSE_DEV_OTP: " TRUE " }),
    /WIKIEXPLORER_EXPOSE_DEV_OTP/,
  );
  assert.doesNotThrow(() => validateEnvironment({ ...PRODUCTION_BASE, WIKIEXPLORER_EXPOSE_DEV_OTP: "false" }));
  assert.doesNotThrow(() => validateEnvironment({ NODE_ENV: "development", WIKIEXPLORER_EXPOSE_DEV_OTP: "true" }));
});

test("rejects an invalid trusted proxy hop count in every environment", () => {
  for (const nodeEnv of ["development", "production"]) {
    for (const value of ["-1", "1 hop", "1.5", "9007199254740992"]) {
      assert.match(
        rejection({ ...PRODUCTION_BASE, NODE_ENV: nodeEnv, WIKIEXPLORER_TRUST_PROXY_HOPS: value }),
        /WIKIEXPLORER_TRUST_PROXY_HOPS must be a non-negative integer/,
        `${nodeEnv} ${value}`,
      );
    }
  }
  assert.equal(appConfig({ WIKIEXPLORER_TRUST_PROXY_HOPS: "-1" }).trustProxyHops, 0);
});

test("production rejects invalid OTP limits while development falls back to the defaults", () => {
  const invalid = {
    WIKIEXPLORER_OTP_RATE_WINDOW_MS: "-1",
    WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT: "nope",
    WIKIEXPLORER_OTP_REQUEST_IP_LIMIT: "0",
  };
  const message = rejection({ ...PRODUCTION_BASE, ...invalid });
  assert.match(message, /WIKIEXPLORER_OTP_RATE_WINDOW_MS must be a positive integer/);
  assert.match(message, /WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT must be a positive integer/);
  assert.match(message, /WIKIEXPLORER_OTP_REQUEST_IP_LIMIT must be a positive integer/);

  assert.doesNotThrow(() => validateEnvironment({ NODE_ENV: "development", ...invalid }));
  const config = appConfig({ NODE_ENV: "development", ...invalid });
  assert.equal(config.otp.windowMs, 900_000);
  assert.equal(config.otp.requestEmailLimit, 3);
  assert.equal(config.otp.requestAddressLimit, 20);
});

test("lists every invalid variable in one error", () => {
  const message = rejection({
    NODE_ENV: "production",
    WIKIEXPLORER_BACKEND_PORT: "99999",
    WIKIEXPLORER_EXPOSE_DEV_OTP: "true",
    WIKIEXPLORER_TRUST_PROXY_HOPS: "-2",
    WIKIEXPLORER_OTP_RATE_MAX_BUCKETS: "abc",
  });
  assert.match(message, /^Invalid environment configuration \(5 problems\):/);
  for (const name of [
    "WIKIEXPLORER_AUTH_SECRET",
    "WIKIEXPLORER_BACKEND_PORT",
    "WIKIEXPLORER_EXPOSE_DEV_OTP",
    "WIKIEXPLORER_TRUST_PROXY_HOPS",
    "WIKIEXPLORER_OTP_RATE_MAX_BUCKETS",
  ]) {
    assert.ok(message.includes(name), `${name} missing from: ${message}`);
  }
});

test("rejects an unknown NODE_ENV and an out-of-range port", () => {
  assert.match(rejection({ NODE_ENV: "staging" }), /NODE_ENV must be one of/);
  assert.match(rejection({ WIKIEXPLORER_BACKEND_PORT: "0" }), /WIKIEXPLORER_BACKEND_PORT/);
  assert.equal(appConfig({ WIKIEXPLORER_BACKEND_PORT: "70000" }).port, 4000);
});

test("appConfig re-reads the environment on every call", () => {
  const env: NodeJS.ProcessEnv = { WIKIEXPLORER_DATA_DIR: "first" };
  assert.equal(appConfig(env).dataDir, "first");
  env.WIKIEXPLORER_DATA_DIR = "second";
  assert.equal(appConfig(env).dataDir, "second");
});
