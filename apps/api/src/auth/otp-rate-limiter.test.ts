import assert from "node:assert/strict";
import { test } from "node:test";

import {
  OtpRateLimitException,
  OtpRateLimiter,
  otpRateLimitSettings,
  type OtpRateLimitSettings,
} from "./otp-rate-limiter";

function settings(overrides: Partial<OtpRateLimitSettings> = {}): OtpRateLimitSettings {
  return {
    windowMs: 1_000,
    requestEmailLimit: 3,
    requestAddressLimit: 20,
    verifyAddressEmailLimit: 10,
    maxBuckets: 10,
    ...overrides,
  };
}

test("rate-limits requests by normalized email and returns a retry delay", () => {
  let now = 0;
  const limiter = new OtpRateLimiter(settings({ requestEmailLimit: 2 }), () => now);

  limiter.consumeRequest("person@example.com", "203.0.113.10");
  limiter.consumeRequest("person@example.com", "203.0.113.10");

  assert.throws(
    () => limiter.consumeRequest("person@example.com", "203.0.113.10"),
    (error: unknown) => error instanceof OtpRateLimitException && error.retryAfterSeconds === 1,
  );

  now = 1_000;
  limiter.consumeRequest("person@example.com", "203.0.113.10");
});

test("normalizes the request address for the shared IP bucket", () => {
  const limiter = new OtpRateLimiter(settings({ requestEmailLimit: 10, requestAddressLimit: 2 }), () => 0);

  limiter.consumeRequest("one@example.com", " 203.0.113.10 ");
  limiter.consumeRequest("two@example.com", "203.0.113.10");

  assert.throws(
    () => limiter.consumeRequest("three@example.com", "203.0.113.10"),
    OtpRateLimitException,
  );
});

test("keeps verification buckets separate for different email addresses", () => {
  const limiter = new OtpRateLimiter(settings({ verifyAddressEmailLimit: 1 }), () => 0);

  limiter.consumeVerification("one@example.com", "203.0.113.10");
  assert.throws(
    () => limiter.consumeVerification("one@example.com", "203.0.113.10"),
    OtpRateLimitException,
  );
  limiter.consumeVerification("two@example.com", "203.0.113.10");
});

test("bounds the number of retained buckets and rejects invalid configuration values", () => {
  let now = 0;
  const limiter = new OtpRateLimiter(settings({ requestEmailLimit: 100, requestAddressLimit: 100, maxBuckets: 2 }), () => now);

  for (let index = 0; index < 10; index += 1) {
    limiter.consumeRequest(`person-${index}@example.com`, `203.0.113.${index + 1}`);
    now += 1;
  }
  assert.ok(limiter.bucketCount() <= 2);

  const configured = otpRateLimitSettings({
    WIKIEXPLORER_OTP_RATE_WINDOW_MS: "-1",
    WIKIEXPLORER_OTP_REQUEST_EMAIL_LIMIT: "nope",
    WIKIEXPLORER_OTP_REQUEST_IP_LIMIT: "7",
    WIKIEXPLORER_OTP_VERIFY_IP_EMAIL_LIMIT: "9",
    WIKIEXPLORER_OTP_RATE_MAX_BUCKETS: "11",
  });
  assert.equal(configured.windowMs, 15 * 60 * 1000);
  assert.equal(configured.requestEmailLimit, 3);
  assert.equal(configured.requestAddressLimit, 7);
  assert.equal(configured.verifyAddressEmailLimit, 9);
  assert.equal(configured.maxBuckets, 11);
});
