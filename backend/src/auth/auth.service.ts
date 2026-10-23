import { Injectable } from "@nestjs/common";
import { DatabaseService } from "../database/database.service";
import { OtpMailerService } from "./otp-mailer.service";
import { OtpRateLimiter } from "./otp-rate-limiter";
import { normalizeEmail } from "./operations/normalize-email";
import { authSecret } from "./operations/auth-secret";
import { hashOtp } from "./operations/hash-otp";
import { normalizeOtpCode } from "./operations/normalize-otp-code";
import { generateOtpCode } from "./operations/generate-otp-code";
import { hashToken } from "./operations/hash-token";
import { usesFixedOtp } from "./operations/uses-fixed-otp";
import { isDevelopmentEnvironment } from "./operations/is-development-environment";
import { otpRequestResponse } from "./operations/otp-request-response";
import { cleanupExpiredRecords } from "./operations/cleanup-expired-records";
import { requestOtp } from "./operations/request-otp";
import { verifyOtp } from "./operations/verify-otp";
import { listManagedUsers } from "./operations/list-managed-users";
import { createManagedUser } from "./operations/create-managed-user";
import { setManagedUserRole } from "./operations/set-managed-user-role";
import { deleteManagedUser } from "./operations/delete-managed-user";
import { isConfiguredAdminEmail } from "./operations/is-configured-admin-email";
import { configuredAdminEmails } from "./operations/configured-admin-emails";
import { updateProfile } from "./operations/update-profile";
import { getProfileAvatar } from "./operations/get-profile-avatar";
import { getUserForSessionToken } from "./operations/get-user-for-session-token";
import { revokeSession } from "./operations/revoke-session";

export * from "./auth.shared";

@Injectable()
export class AuthService {
  constructor(
    readonly database: DatabaseService,
    readonly otpMailer: OtpMailerService,
    readonly otpRateLimiter: OtpRateLimiter,
  ) {}

  normalizeEmail = normalizeEmail;
  authSecret = authSecret;
  hashOtp = hashOtp;
  normalizeOtpCode = normalizeOtpCode;
  generateOtpCode = generateOtpCode;
  hashToken = hashToken;
  usesFixedOtp = usesFixedOtp;
  isDevelopmentEnvironment = isDevelopmentEnvironment;
  otpRequestResponse = otpRequestResponse;
  cleanupExpiredRecords = cleanupExpiredRecords;
  requestOtp = requestOtp;
  verifyOtp = verifyOtp;
  listManagedUsers = listManagedUsers;
  createManagedUser = createManagedUser;
  setManagedUserRole = setManagedUserRole;
  deleteManagedUser = deleteManagedUser;
  isConfiguredAdminEmail = isConfiguredAdminEmail;
  configuredAdminEmails = configuredAdminEmails;
  updateProfile = updateProfile;
  getProfileAvatar = getProfileAvatar;
  getUserForSessionToken = getUserForSessionToken;
  revokeSession = revokeSession;
}
