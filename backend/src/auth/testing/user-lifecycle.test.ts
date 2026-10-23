import assert from "node:assert/strict";
import { test } from "node:test";
import { createFixture, captureHttpFailure } from "./auth-test-fixture";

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
