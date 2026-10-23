import { ForbiddenException } from "@nestjs/common";
import { and, desc, eq, isNull } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { otpChallenges, users } from "../../database/schema";
import { DEVELOPMENT_OTP, OTP_TTL_MS } from "../auth.constants";
import type { AuthService } from "../auth.service";
import { OTP_COOLDOWN_MS, OTP_ACCESS_DENIED_MESSAGE, ChallengeRow } from "../auth.shared";

export async function requestOtp(this: AuthService, email: string, requestAddress = "unknown") {
  const normalizedEmail = this.normalizeEmail(email);
  if (!this.isDevelopmentEnvironment()) {
    this.otpRateLimiter.consumeRequest(normalizedEmail, requestAddress);
  }
  const now = Date.now();
  this.cleanupExpiredRecords(now);
  const allowedUser = this.database.orm
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, normalizedEmail), eq(users.isActive, true), isNull(users.deletedAt)))
    .get();
  if (!allowedUser) {
    throw new ForbiddenException(OTP_ACCESS_DENIED_MESSAGE);
  }

  const latest = this.database.orm
    .select()
    .from(otpChallenges)
    .where(and(eq(otpChallenges.email, normalizedEmail), eq(otpChallenges.used, false)))
    .orderBy(desc(otpChallenges.requestedAt))
    .limit(1)
    .get() as ChallengeRow | undefined;

  if (latest) {
    const elapsedMs = now - Date.parse(latest.requestedAt);
    if (elapsedMs < OTP_COOLDOWN_MS) {
      return this.otpRequestResponse(undefined, Math.max(1, Math.ceil((OTP_COOLDOWN_MS - elapsedMs) / 1000)));
    }
  }

  const code = this.usesFixedOtp() ? DEVELOPMENT_OTP : this.generateOtpCode();
  const challengeId = randomUUID();
  this.database.orm
    .update(otpChallenges)
    .set({ used: true })
    .where(and(eq(otpChallenges.email, normalizedEmail), eq(otpChallenges.used, false)))
    .run();
  this.database.orm.insert(otpChallenges).values({
    id: challengeId,
    email: normalizedEmail,
    codeHash: this.hashOtp(normalizedEmail, code),
    requestedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + OTP_TTL_MS).toISOString(),
    attempts: 0,
    used: false,
  }).run();

  try {
    await this.otpMailer.send(normalizedEmail, code);
  } catch (error) {
    this.database.orm.update(otpChallenges).set({ used: true }).where(eq(otpChallenges.id, challengeId)).run();
    throw error;
  }

  return this.otpRequestResponse(code);
}
