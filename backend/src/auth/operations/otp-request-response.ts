import { OTP_TTL_MS } from "../auth.constants";
import type { AuthService } from "../auth.service";
import { OTP_RESEND_COOLDOWN_SECONDS } from "../auth.shared";

export function otpRequestResponse(this: AuthService, code?: string, resendAvailableInSeconds = OTP_RESEND_COOLDOWN_SECONDS) {
  return {
    expiresInSeconds: OTP_TTL_MS / 1000,
    resendAvailableInSeconds,
    ...(code && process.env.NODE_ENV === "development" && process.env.WIKIEXPLORER_EXPOSE_DEV_OTP === "true"
      ? { devCode: code }
      : {}),
  };
}
