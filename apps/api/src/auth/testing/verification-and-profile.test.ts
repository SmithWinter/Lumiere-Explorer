import assert from "node:assert/strict";
import { test } from "node:test";
import { otpChallenges, users } from "../../database/schema";
import { MAX_PROFILE_AVATAR_BYTES } from "../auth.constants";
import { KNOWN_EMAIL, createFixture, captureHttpFailure } from "./auth-test-fixture";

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
