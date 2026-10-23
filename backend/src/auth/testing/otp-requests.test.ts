import assert from "node:assert/strict";
import { test } from "node:test";
import { otpChallenges } from "../../database/schema";
import { KNOWN_EMAIL, createFixture, captureHttpFailure } from "./auth-test-fixture";

test("rejects unknown and soft-deleted production OTP requests and keeps verification generic", async () => {
  const fixture = createFixture("production", "false");
  try {
    const knownResponse = await fixture.service.requestOtp(KNOWN_EMAIL, "known-request");
    const deletedUser = fixture.service.createManagedUser("deleted-member@example.test", "member");
    fixture.service.deleteManagedUser("known-user", deletedUser.id);

    assert.deepEqual(knownResponse, { expiresInSeconds: 600, resendAvailableInSeconds: 60 });
    const unknownFailure = await captureHttpFailure(() => fixture.service.requestOtp("unknown@example.test", "unknown-request"));
    const deletedFailure = await captureHttpFailure(() => fixture.service.requestOtp(deletedUser.email, "deleted-request"));
    assert.deepEqual(unknownFailure, deletedFailure);
    assert.deepEqual(unknownFailure, {
      status: 403,
      message: "Email này chưa được cấp quyền truy cập hoặc tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.",
    });
    assert.equal(fixture.sentCodes.length, 1);
    const challengeCount = (fixture.database.db.prepare("SELECT COUNT(*) AS count FROM otp_challenges").get() as { count: number }).count;
    assert.equal(challengeCount, 1);

    const invalidCode = "000000";
    const knownVerificationFailure = await captureHttpFailure(() => fixture.service.verifyOtp(KNOWN_EMAIL, invalidCode, "known-verify"));
    const unknownVerificationFailure = await captureHttpFailure(() => fixture.service.verifyOtp("unknown@example.test", invalidCode, "unknown-verify"));
    const deletedVerificationFailure = await captureHttpFailure(() => fixture.service.verifyOtp(deletedUser.email, invalidCode, "deleted-verify"));
    assert.deepEqual(knownVerificationFailure, unknownVerificationFailure);
    assert.deepEqual(unknownVerificationFailure, deletedVerificationFailure);
    assert.deepEqual(knownVerificationFailure, {
      status: 400,
      message: "Mã OTP không hợp lệ hoặc đã hết hạn.",
    });
  } finally {
    fixture.close();
  }
});

test("keeps the explicit fixed OTP response limited to development", async () => {
  const fixture = createFixture("development", "true");
  try {
    assert.deepEqual(await fixture.service.requestOtp(KNOWN_EMAIL, "development-request"), {
      expiresInSeconds: 600,
      resendAvailableInSeconds: 60,
      devCode: "A8K4M2",
    });
  } finally {
    fixture.close();
  }
});

test("keeps OTP abuse controls active in production", async () => {
  const fixture = createFixture("production", "false", {
    requestEmailLimit: 1,
    requestAddressLimit: 1,
    verifyAddressEmailLimit: 1,
  });
  try {
    await fixture.service.requestOtp(KNOWN_EMAIL, "production-request");
    await assert.rejects(
      () => fixture.service.requestOtp(KNOWN_EMAIL, "production-request"),
      /Bạn đã gửi quá nhiều yêu cầu/,
    );

    const verifyFixture = createFixture("production", "false", {
      requestEmailLimit: 10,
      requestAddressLimit: 10,
      verifyAddressEmailLimit: 100,
    });
    try {
      const response = await verifyFixture.service.requestOtp(KNOWN_EMAIL, "production-verify");
      assert.deepEqual(response, { expiresInSeconds: 600, resendAvailableInSeconds: 60 });
      assert.match(verifyFixture.sentCodes[0] ?? "", /^[A-Z0-9]{6}$/);
      assert.match(verifyFixture.sentCodes[0] ?? "", /[A-Z]/);
      assert.match(verifyFixture.sentCodes[0] ?? "", /[2-9]/);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await captureHttpFailure(() => verifyFixture.service.verifyOtp(KNOWN_EMAIL, "000000", "production-verify"));
      }
      await captureHttpFailure(() => verifyFixture.service.verifyOtp(KNOWN_EMAIL, "000000", "production-verify"));
      await captureHttpFailure(() => verifyFixture.service.verifyOtp(KNOWN_EMAIL, "000000", "production-verify"));
    } finally {
      verifyFixture.close();
    }
  } finally {
    fixture.close();
  }
});

test("bypasses OTP abuse controls in development", async () => {
  const fixture = createFixture("development", "true", {
    requestEmailLimit: 1,
    requestAddressLimit: 1,
    verifyAddressEmailLimit: 1,
  });
  try {
    const firstResponse = await fixture.service.requestOtp(KNOWN_EMAIL, "development-request");
    assert.deepEqual(firstResponse, {
      expiresInSeconds: 600,
      resendAvailableInSeconds: 60,
      devCode: "A8K4M2",
    });

    const cooldownResponse = await fixture.service.requestOtp(KNOWN_EMAIL, "development-request");
    assert.equal(cooldownResponse.expiresInSeconds, 600);
    assert.ok(cooldownResponse.resendAvailableInSeconds >= 1);
    assert.ok(cooldownResponse.resendAvailableInSeconds <= 60);
    assert.equal("devCode" in cooldownResponse, false);
    assert.equal(fixture.sentCodes.length, 1);

    fixture.database.orm.update(otpChallenges).set({
      requestedAt: new Date(0).toISOString(),
    }).run();
    const secondResponse = await fixture.service.requestOtp(KNOWN_EMAIL, "development-request");
    assert.equal(secondResponse.devCode, "A8K4M2");
    assert.equal(fixture.sentCodes.length, 2);

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await captureHttpFailure(() => fixture.service.verifyOtp(KNOWN_EMAIL, "000000", "development-verify"));
    }

    const verified = await fixture.service.verifyOtp(KNOWN_EMAIL, "a8k4m2", "development-verify");
    assert.equal(verified.user.email, KNOWN_EMAIL);
  } finally {
    fixture.close();
  }
});

test("enforces the OTP resend cooldown in development", async () => {
  const fixture = createFixture("development", "true");
  try {
    await fixture.service.requestOtp(KNOWN_EMAIL, "development-request");
    const retryResponse = await fixture.service.requestOtp(KNOWN_EMAIL, "development-request");

    assert.equal(fixture.sentCodes.length, 1);
    assert.ok(retryResponse.resendAvailableInSeconds >= 1);
    assert.ok(retryResponse.resendAvailableInSeconds <= 60);
  } finally {
    fixture.close();
  }
});
