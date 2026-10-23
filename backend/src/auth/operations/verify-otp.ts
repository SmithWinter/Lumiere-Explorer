import { BadRequestException } from "@nestjs/common";
import { and, desc, eq, isNull } from "drizzle-orm";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { otpChallenges, sessions, users } from "../../database/schema";
import type { AuthService } from "../auth.service";
import { MAX_OTP_ATTEMPTS, SESSION_TTL_MS, GENERIC_OTP_FAILURE_MESSAGE, UserRow, ChallengeRow, publicUser } from "../auth.shared";

export async function verifyOtp(this: AuthService, email: string, code: string, requestAddress = "unknown") {
  const normalizedEmail = this.normalizeEmail(email);
  if (!this.isDevelopmentEnvironment()) {
    this.otpRateLimiter.consumeVerification(normalizedEmail, requestAddress);
  }
  const now = Date.now();
  this.cleanupExpiredRecords(now);
  const allowedUser = this.database.orm
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, normalizedEmail), eq(users.isActive, true), isNull(users.deletedAt)))
    .get();
  if (!allowedUser) {
    throw new BadRequestException(GENERIC_OTP_FAILURE_MESSAGE);
  }

  const challenge = this.database.orm
    .select()
    .from(otpChallenges)
    .where(and(eq(otpChallenges.email, normalizedEmail), eq(otpChallenges.used, false)))
    .orderBy(desc(otpChallenges.requestedAt))
    .limit(1)
    .get() as ChallengeRow | undefined;

  if (!challenge || Date.parse(challenge.expiresAt) <= now) {
    throw new BadRequestException(GENERIC_OTP_FAILURE_MESSAGE);
  }
  if (!this.isDevelopmentEnvironment() && challenge.attempts >= MAX_OTP_ATTEMPTS) {
    this.database.orm.update(otpChallenges).set({ used: true }).where(eq(otpChallenges.id, challenge.id)).run();
    throw new BadRequestException(GENERIC_OTP_FAILURE_MESSAGE);
  }

  const expected = Buffer.from(challenge.codeHash, "hex");
  const received = Buffer.from(this.hashOtp(normalizedEmail, this.normalizeOtpCode(code)), "hex");
  const isValid = expected.length === received.length && timingSafeEqual(expected, received);
  if (!isValid) {
    if (!this.isDevelopmentEnvironment()) {
      const attempts = challenge.attempts + 1;
      this.database.orm.update(otpChallenges).set({
        attempts,
        used: attempts >= MAX_OTP_ATTEMPTS,
      }).where(eq(otpChallenges.id, challenge.id)).run();
    }
    throw new BadRequestException(GENERIC_OTP_FAILURE_MESSAGE);
  }

  const sessionToken = randomBytes(32).toString("base64url");
  const sessionHash = this.hashToken(sessionToken);
  const timestamp = new Date(now).toISOString();
  const user = this.database.orm.transaction((tx) => {
    tx.update(otpChallenges).set({ used: true }).where(eq(otpChallenges.id, challenge.id)).run();
    const userRow = tx
      .select()
      .from(users)
      .where(and(eq(users.email, normalizedEmail), eq(users.isActive, true), isNull(users.deletedAt)))
      .get() as UserRow | undefined;
    if (!userRow) {
      throw new BadRequestException(GENERIC_OTP_FAILURE_MESSAGE);
    }
    tx.update(users).set({ lastLoginAt: timestamp }).where(eq(users.id, userRow.id)).run();
    // One account has one active device session. A new successful OTP login
    // invalidates the previous device before the new session is stored.
    tx.delete(sessions).where(eq(sessions.userId, userRow.id)).run();
    tx.insert(sessions).values({
      tokenHash: sessionHash,
      userId: userRow.id,
      createdAt: timestamp,
      expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
    }).run();
    return { ...userRow, lastLoginAt: timestamp };
  });

  return {
    sessionToken,
    user: publicUser(user),
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}
