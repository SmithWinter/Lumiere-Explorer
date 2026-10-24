import { Injectable, ServiceUnavailableException } from "@nestjs/common";

import { appConfig } from "../config/app-config";
import { FileLoggerService } from "../common/file-logger.service";
import { OTP_TTL_MINUTES } from "./auth.constants";
import { renderOtpEmail, resolveBrandLogoUrl, resolveLoginUrl } from "./otp-email-template";

const RESEND_REQUEST_TIMEOUT_MS = 15_000;

@Injectable()
export class OtpMailerService {
  constructor(private readonly logger: FileLoggerService) {}

  async send(email: string, code: string) {
    const config = appConfig();
    const apiKey = config.resendApiKey;
    const from = config.emailFrom;
    const isDevelopment = config.isDevelopment;

    if (!apiKey || !from) {
      if (isDevelopment) {
        this.logger.logEvent(
          "otp_fallback_selected",
          { delivery: "console", email },
          "OtpMailer",
          "warn",
        );
        return "console" as const;
      }
      throw new ServiceUnavailableException("Resend OTP chưa được cấu hình.");
    }

    const template = renderOtpEmail({
      code,
      expiresInMinutes: OTP_TTL_MINUTES,
      loginUrl: resolveLoginUrl(),
      logoUrl: resolveBrandLogoUrl(),
    });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), RESEND_REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: template.subject,
          html: template.html,
          text: template.text,
        }),
        signal: controller.signal,
      });
    } catch {
      throw new ServiceUnavailableException("Không thể kết nối Resend để gửi OTP lúc này.");
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      throw new ServiceUnavailableException("Resend không thể gửi email OTP lúc này.");
    }

    return "email" as const;
  }
}
