import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { HttpException } from "@nestjs/common";

import { DatabaseService } from "../database/database.service";
import { otpChallenges, users } from "../database/schema";
import { MAX_PROFILE_AVATAR_BYTES } from "./auth.constants";
import type { OtpMailerService } from "./otp-mailer.service";
import { AuthService } from "./auth.service";
import { OtpRateLimiter, type OtpRateLimitSettings } from "./otp-rate-limiter";

const KNOWN_EMAIL = "known-member@example.test";

const ENV_KEYS = [
  "NODE_ENV",
  "WIKIEXPLORER_AUTH_SECRET",
  "WIKIEXPLORER_DATA_DIR",
  "WIKIEXPLORER_ADMIN_EMAILS",
  "WIKIEXPLORER_EXPOSE_DEV_OTP",
] as const;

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

function createFixture(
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

async function captureHttpFailure(action: () => Promise<unknown>) {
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

test("keeps missing and expired OTP verification failures generic", async () => {
  const fixture = createFixture("production", "false");
  try {
    const missingFailure = await captureHttpFailure(() => fixture.service.verifyOtp(KNOWN_EMAIL, "000000", "missing-verify"));

    await fixture.service.requestOtp(KNOWN_EMAIL, "expired-request");
    fixture.database.orm.update(otpChallenges).set({
      expiresAt: new Date(0).toISOString(),
    }).run();
    const expiredFailure = await captureHttpFailure(() => fixture.service.verifyOtp(KNOWN_EMAIL, "000000", "expired-verify"));

    assert.deepEqual(missingFailure, {
      status: 400,
      message: "Mã OTP không hợp lệ hoặc đã hết hạn.",
    });
    assert.deepEqual(expiredFailure, missingFailure);
  } finally {
    fixture.close();
  }
});

test("updates a profile without changing the email and serves a validated avatar", () => {
  const fixture = createFixture("development", "true");
  try {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const updated = fixture.service.updateProfile("known-user", {
      displayName: "  Wiki Admin  ",
      department: "  Platform  ",
      jobTitle: "  Knowledge Engineer  ",
      avatar: {
        buffer: png,
        mimetype: "image/png",
        size: png.byteLength,
      },
    });

    assert.equal(updated.email, KNOWN_EMAIL);
    assert.equal(updated.displayName, "Wiki Admin");
    assert.equal(updated.department, "Platform");
    assert.equal(updated.jobTitle, "Knowledge Engineer");
    assert.match(updated.avatarUrl ?? "", /^\/auth\/profile\/avatar\?v=/);
    const storedUser = fixture.database.db.prepare("SELECT email FROM users WHERE id = ?").get("known-user") as { email: string };
    assert.equal(storedUser.email, KNOWN_EMAIL);

    const served = fixture.service.getProfileAvatar("known-user");
    assert.equal(served.mimeType, "image/png");
    assert.deepEqual(served.buffer, png);

    const resetName = fixture.service.updateProfile("known-user", { displayName: "   " });
    assert.equal(resetName.displayName, "known-member");
    assert.equal(resetName.department, "Platform");
    assert.equal(resetName.jobTitle, "Knowledge Engineer");
    assert.match(resetName.avatarUrl ?? "", /^\/auth\/profile\/avatar\?v=/);

    const cleared = fixture.service.updateProfile("known-user", { department: "", jobTitle: "" });
    assert.equal(cleared.department, null);
    assert.equal(cleared.jobTitle, null);

    assert.throws(() => fixture.service.updateProfile("known-user", {
      avatar: {
        buffer: Buffer.from("not-an-image"),
        mimetype: "image/png",
        size: 12,
      },
    }), /Avatar chỉ nhận/);
    assert.throws(() => fixture.service.updateProfile("known-user", {
      avatar: {
        buffer: Buffer.alloc(MAX_PROFILE_AVATAR_BYTES + 1),
        mimetype: "image/png",
        size: MAX_PROFILE_AVATAR_BYTES + 1,
      },
    }), /không được vượt quá 5 MB/);
    assert.throws(() => fixture.service.updateProfile("known-user", {
      department: "D".repeat(81),
    }), /Phòng ban không được vượt quá 80 ký tự/);
  } finally {
    fixture.close();
  }
});

test("soft deletes members, invalidates access, and restores the same email", async () => {
  const fixture = createFixture("development", "true");
  try {
    const member = fixture.service.createManagedUser("removed-member@example.test", "member");
    await fixture.service.requestOtp(member.email, "member-request");
    const verified = await fixture.service.verifyOtp(member.email, "A8K4M2", "member-verify");
    assert.equal(fixture.service.getUserForSessionToken(verified.sessionToken)?.email, member.email);

    await fixture.service.requestOtp(member.email, "member-pending-request");
    const deleted = fixture.service.deleteManagedUser("known-user", member.id);
    assert.equal(deleted.id, member.id);
    assert.equal(fixture.service.listManagedUsers().some((user) => user.id === member.id), false);
    assert.equal(fixture.service.getUserForSessionToken(verified.sessionToken), null);
    assert.deepEqual(
      await captureHttpFailure(() => fixture.service.verifyOtp(member.email, "A8K4M2", "member-verify-after-delete")),
      { status: 400, message: "Mã OTP không hợp lệ hoặc đã hết hạn." },
    );

    const restored = fixture.service.createManagedUser(member.email, "member");
    assert.equal(restored.id, member.id);
    assert.equal(restored.isActive, true);
    assert.equal(fixture.service.listManagedUsers().filter((user) => user.email === member.email).length, 1);
  } finally {
    fixture.close();
  }
});

test("protects the current user and every admin from soft delete", () => {
  const fixture = createFixture("development", "true");
  try {
    const admin = fixture.service.createManagedUser("protected-admin@example.test", "admin");
    assert.throws(
      () => fixture.service.deleteManagedUser("known-user", admin.id),
      /Tài khoản quản trị không thể bị xoá/,
    );
    assert.throws(
      () => fixture.service.deleteManagedUser("known-user", "known-user"),
      /Bạn không thể xoá tài khoản đang đăng nhập/,
    );
  } finally {
    fixture.close();
  }
});
