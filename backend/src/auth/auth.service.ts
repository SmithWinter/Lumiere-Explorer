import { Injectable, InternalServerErrorException, BadRequestException, NotFoundException, ForbiddenException } from "@nestjs/common";
import { DatabaseService } from "../database/database.service";
import { OtpMailerService } from "./otp-mailer.service";
import { OtpRateLimiter } from "./otp-rate-limiter";
import { eq, lt, or, and, isNull, gt, asc, desc, sql } from "drizzle-orm";
import { otpChallenges, sessions, users } from "../database/schema";
import { randomUUID, randomInt, createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { ManagedUserRecord, UserRole } from "../common/types";
import { UserRow, publicUser, OTP_RESEND_COOLDOWN_SECONDS, OTP_COOLDOWN_MS, OTP_ACCESS_DENIED_MESSAGE, ChallengeRow, MAX_PROFILE_TEXT_LENGTH, ProfileAvatarUpload, detectAvatarMimeType, MAX_OTP_ATTEMPTS, SESSION_TTL_MS, GENERIC_OTP_FAILURE_MESSAGE } from "./auth.shared";
import { OTP_DIGIT_ALPHABET, OTP_ALPHABET, OTP_CODE_LENGTH, OTP_LETTER_ALPHABET, OTP_TTL_MS, DEVELOPMENT_OTP, MAX_PROFILE_AVATAR_BYTES } from "./auth.constants";

export * from "./auth.shared";

@Injectable()
export class AuthService {
  constructor(
    readonly database: DatabaseService,
    readonly otpMailer: OtpMailerService,
    readonly otpRateLimiter: OtpRateLimiter,
  ) {}

  private normalizeEmail(email: unknown) {
    const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) {
      throw new BadRequestException("Email không hợp lệ.");
    }
    return normalized;
  }

  private authSecret() {
    const secret = process.env.WIKIEXPLORER_AUTH_SECRET?.trim();
    if (!secret) {
      throw new InternalServerErrorException("WIKIEXPLORER_AUTH_SECRET chưa được cấu hình.");
    }
    return secret;
  }

  private hashOtp(email: string, code: string) {
    return createHmac("sha256", this.authSecret()).update(`${email}:${code}`).digest("hex");
  }

  private normalizeOtpCode(code: unknown) {
    return typeof code === "string" ? code.trim().toUpperCase() : "";
  }

  private generateOtpCode() {
    const code = [
      OTP_LETTER_ALPHABET[randomInt(0, OTP_LETTER_ALPHABET.length)],
      OTP_DIGIT_ALPHABET[randomInt(0, OTP_DIGIT_ALPHABET.length)],
      ...Array.from({ length: OTP_CODE_LENGTH - 2 }, () => OTP_ALPHABET[randomInt(0, OTP_ALPHABET.length)]),
    ];
    for (let index = code.length - 1; index > 0; index -= 1) {
      const swapIndex = randomInt(0, index + 1);
      [code[index], code[swapIndex]] = [code[swapIndex], code[index]];
    }
    return code.join("");
  }

  private hashToken(token: string) {
    return createHash("sha256").update(token).digest("hex");
  }

  private usesFixedOtp() {
    return this.isDevelopmentEnvironment();
  }

  private isDevelopmentEnvironment() {
    return process.env.NODE_ENV === "development";
  }

  private otpRequestResponse(code?: string, resendAvailableInSeconds = OTP_RESEND_COOLDOWN_SECONDS) {
    return {
      expiresInSeconds: OTP_TTL_MS / 1000,
      resendAvailableInSeconds,
      ...(code && process.env.NODE_ENV === "development" && process.env.WIKIEXPLORER_EXPOSE_DEV_OTP === "true"
        ? { devCode: code }
        : {}),
    };
  }

  private cleanupExpiredRecords(now: number) {
    this.database.orm
      .delete(otpChallenges)
      .where(or(
        eq(otpChallenges.used, true),
        lt(otpChallenges.expiresAt, new Date(now - 24 * 60 * 60 * 1000).toISOString()),
      ))
      .run();
    this.database.orm
      .delete(sessions)
      .where(lt(sessions.expiresAt, new Date(now).toISOString()))
      .run();
  }

  async requestOtp(email: string, requestAddress = "unknown") {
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

  async verifyOtp(email: string, code: string, requestAddress = "unknown") {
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

  listManagedUsers(): ManagedUserRecord[] {
    const rows = this.database.orm
      .select()
      .from(users)
      .where(isNull(users.deletedAt))
      .orderBy(
        sql<number>`CASE WHEN ${users.role} = 'admin' THEN 0 ELSE 1 END`,
        desc(users.isActive),
        asc(users.email),
      )
      .all() as UserRow[];
    return rows.map((row) => ({
      ...publicUser(row),
      isActive: row.isActive,
      isRoleProtected: this.isConfiguredAdminEmail(row.email),
    }));
  }

  createManagedUser(email: string, role: UserRole = "member") {
    const normalizedEmail = this.normalizeEmail(email);
    const existing = this.database.orm
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .get() as UserRow | undefined;
    const now = new Date().toISOString();

    if (existing) {
      if (existing.isActive) {
        throw new BadRequestException("Email này đã được cấp quyền truy cập Lumiere Explorer.");
      }
      this.database.orm.update(users).set({ role, isActive: true, deletedAt: null }).where(eq(users.id, existing.id)).run();
      return {
        ...publicUser({ ...existing, role, isActive: true, deletedAt: null }),
        isActive: true,
        isRoleProtected: this.isConfiguredAdminEmail(existing.email),
      } satisfies ManagedUserRecord;
    }

    const row: UserRow = {
      id: randomUUID(),
      email: normalizedEmail,
      role,
      displayName: null,
      department: null,
      jobTitle: null,
      avatarData: null,
      avatarMimeType: null,
      avatarUpdatedAt: null,
      isActive: true,
      deletedAt: null,
      createdAt: now,
      lastLoginAt: "",
    };
    this.database.orm.insert(users).values(row).run();
    return {
      ...publicUser(row),
      isActive: true,
      isRoleProtected: this.isConfiguredAdminEmail(row.email),
    } satisfies ManagedUserRecord;
  }

  setManagedUserRole(currentUserId: string, userId: string, role: UserRole) {
    const row = this.database.orm.select().from(users).where(and(eq(users.id, userId), isNull(users.deletedAt))).get() as UserRow | undefined;
    if (!row) {
      throw new BadRequestException("Người dùng không tồn tại.");
    }

    if (role !== row.role) {
      if (row.id === currentUserId) {
        throw new BadRequestException("Bạn không thể tự thay đổi vai trò của chính mình.");
      }
      if (this.isConfiguredAdminEmail(row.email)) {
        throw new BadRequestException("Tài khoản trong WIKIEXPLORER_ADMIN_EMAILS không thể thay đổi vai trò.");
      }
      if (row.role === "admin" && row.isActive && role === "member") {
        const activeAdminCount = this.database.orm
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.role, "admin"), eq(users.isActive, true)))
          .all().length;
        if (activeAdminCount <= 1) {
          throw new BadRequestException("Lumiere Explorer cần có ít nhất một quản trị viên đang hoạt động.");
        }
      }
    }

    this.database.orm.update(users).set({ role }).where(eq(users.id, row.id)).run();

    return {
      ...publicUser({ ...row, role }),
      isActive: row.isActive,
      isRoleProtected: this.isConfiguredAdminEmail(row.email),
    } satisfies ManagedUserRecord;
  }

  deleteManagedUser(currentUserId: string, userId: string) {
    const row = this.database.orm
      .select()
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .get() as UserRow | undefined;
    if (!row) {
      throw new BadRequestException("Người dùng không tồn tại.");
    }
    if (row.id === currentUserId) {
      throw new BadRequestException("Bạn không thể xoá tài khoản đang đăng nhập.");
    }
    if (row.role === "admin" || this.isConfiguredAdminEmail(row.email)) {
      throw new BadRequestException("Tài khoản quản trị không thể bị xoá.");
    }

    const deletedAt = new Date().toISOString();
    this.database.orm.transaction((tx) => {
      tx.update(users).set({ isActive: false, deletedAt }).where(eq(users.id, row.id)).run();
      tx.delete(sessions).where(eq(sessions.userId, row.id)).run();
      tx.update(otpChallenges).set({ used: true }).where(and(eq(otpChallenges.email, row.email), eq(otpChallenges.used, false))).run();
    });

    return { id: row.id, email: row.email, deletedAt };
  }

  private isConfiguredAdminEmail(email: string) {
    return this.configuredAdminEmails().has(email.trim().toLowerCase());
  }

  private configuredAdminEmails() {
    return new Set(
      (process.env.WIKIEXPLORER_ADMIN_EMAILS ?? "")
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)),
    );
  }

  updateProfile(userId: string, updates: {
    displayName?: string;
    department?: string;
    jobTitle?: string;
    avatar?: ProfileAvatarUpload;
  }) {
    const row = this.database.orm.select().from(users).where(eq(users.id, userId)).get() as UserRow | undefined;
    if (!row || !row.isActive) {
      throw new NotFoundException("Không tìm thấy tài khoản đang hoạt động.");
    }

    let nextDisplayName = row.displayName;
    if (updates.displayName !== undefined) {
      const normalized = updates.displayName.trim();
      if (normalized.length > MAX_PROFILE_TEXT_LENGTH) {
        throw new BadRequestException("Tên hiển thị không được vượt quá 80 ký tự.");
      }
      nextDisplayName = normalized || null;
    }

    let nextDepartment = row.department;
    if (updates.department !== undefined) {
      const normalized = updates.department.trim();
      if (normalized.length > MAX_PROFILE_TEXT_LENGTH) {
        throw new BadRequestException("Phòng ban không được vượt quá 80 ký tự.");
      }
      nextDepartment = normalized || null;
    }

    let nextJobTitle = row.jobTitle;
    if (updates.jobTitle !== undefined) {
      const normalized = updates.jobTitle.trim();
      if (normalized.length > MAX_PROFILE_TEXT_LENGTH) {
        throw new BadRequestException("Chức vụ không được vượt quá 80 ký tự.");
      }
      nextJobTitle = normalized || null;
    }

    let nextAvatarData = row.avatarData;
    let nextAvatarMimeType = row.avatarMimeType;
    let nextAvatarUpdatedAt = row.avatarUpdatedAt;
    if (updates.avatar) {
      if (updates.avatar.size > MAX_PROFILE_AVATAR_BYTES) {
        throw new BadRequestException("Avatar không được vượt quá 5 MB.");
      }
      const mimeType = detectAvatarMimeType(updates.avatar);
      if (!mimeType || mimeType !== updates.avatar.mimetype) {
        throw new BadRequestException("Avatar chỉ nhận PNG, JPEG, GIF hoặc WebP hợp lệ.");
      }
      nextAvatarData = updates.avatar.buffer.toString("base64");
      nextAvatarMimeType = mimeType;
      nextAvatarUpdatedAt = new Date().toISOString();
    }

    this.database.orm.update(users).set({
      displayName: nextDisplayName,
      department: nextDepartment,
      jobTitle: nextJobTitle,
      avatarData: nextAvatarData,
      avatarMimeType: nextAvatarMimeType,
      avatarUpdatedAt: nextAvatarUpdatedAt,
    }).where(eq(users.id, row.id)).run();

    return publicUser({
      ...row,
      displayName: nextDisplayName,
      department: nextDepartment,
      jobTitle: nextJobTitle,
      avatarData: nextAvatarData,
      avatarMimeType: nextAvatarMimeType,
      avatarUpdatedAt: nextAvatarUpdatedAt,
    });
  }

  getProfileAvatar(userId: string) {
    const row = this.database.orm
      .select({ avatarData: users.avatarData, avatarMimeType: users.avatarMimeType })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.isActive, true), isNull(users.deletedAt)))
      .get();
    if (!row?.avatarData || !row.avatarMimeType) {
      throw new NotFoundException("Tài khoản chưa có avatar.");
    }
    return {
      buffer: Buffer.from(row.avatarData, "base64"),
      mimeType: row.avatarMimeType,
    };
  }

  getUserForSessionToken(token: string | undefined) {
    if (!token) {
      return null;
    }
    this.cleanupExpiredRecords(Date.now());
    const row = this.database.orm
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        displayName: users.displayName,
        department: users.department,
        jobTitle: users.jobTitle,
        avatarData: users.avatarData,
        avatarMimeType: users.avatarMimeType,
        avatarUpdatedAt: users.avatarUpdatedAt,
        isActive: users.isActive,
        deletedAt: users.deletedAt,
        createdAt: users.createdAt,
        lastLoginAt: users.lastLoginAt,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(
        eq(sessions.tokenHash, this.hashToken(token)),
        gt(sessions.expiresAt, new Date().toISOString()),
        eq(users.isActive, true),
        isNull(users.deletedAt),
      ))
      .get();
    return row ? publicUser(row) : null;
  }

  revokeSession(token: string | undefined) {
    if (token) {
      this.database.orm.delete(sessions).where(eq(sessions.tokenHash, this.hashToken(token))).run();
    }
  }
}
