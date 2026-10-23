import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { dismissWikiToasts, showWikiToast } from "@/lib/wiki-notifications";
import { clearWikiQueryCache } from "@/lib/wiki-queries";
import type { WikiUser } from "@/lib/wiki-types";
import { emailValidationMessage, normalizeEmailInput } from "@/lib/wiki-validation";

type OtpResponse = {
  expiresInSeconds: number;
  resendAvailableInSeconds: number;
  devCode?: string;
};

type UseOtpLoginOptions = {
  /** Called with the signed-in user once the code has been verified. */
  onAuthenticated: (user: WikiUser) => void;
  /** Called when the server says this session was ended elsewhere. */
  onSessionEnded: (message: string) => void;
};

export function useOtpLogin({ onAuthenticated, onSessionEnded }: UseOtpLoginOptions) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [resendAvailableAt, setResendAvailableAt] = useState<number | null>(null);
  const [resendSecondsRemaining, setResendSecondsRemaining] = useState(0);

  const startResendCooldown = useCallback((seconds: number) => {
    const safeSeconds = Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : 0;
    if (safeSeconds === 0) {
      setResendAvailableAt(null);
      setResendSecondsRemaining(0);
      return;
    }
    setResendAvailableAt(Date.now() + safeSeconds * 1000);
    setResendSecondsRemaining(safeSeconds);
  }, []);

  useEffect(() => {
    if (resendAvailableAt === null) {
      return undefined;
    }

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((resendAvailableAt - Date.now()) / 1000));
      setResendSecondsRemaining(remaining);
      if (remaining === 0) {
        setResendAvailableAt(null);
      }
    };

    updateRemaining();
    const intervalId = window.setInterval(updateRemaining, 250);
    return () => window.clearInterval(intervalId);
  }, [resendAvailableAt]);

  const resetOtp = useCallback(() => {
    setOtpRequested(false);
    setOtp("");
    setResendAvailableAt(null);
    setResendSecondsRemaining(0);
  }, []);

  const handleRequestOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    dismissWikiToasts();
    const normalizedEmail = normalizeEmailInput(email);
    const emailError = emailValidationMessage(normalizedEmail);
    if (emailError) {
      showWikiToast(emailError);
      return;
    }

    setEmail(normalizedEmail);
    setAuthBusy(true);
    try {
      const result = await apiRequest<OtpResponse>("/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      setOtpRequested(true);
      setOtp("");
      startResendCooldown(result.resendAvailableInSeconds);
      showWikiToast(
        result.devCode
          ? `Đã tạo OTP môi trường dev: ${result.devCode}`
          : "Nếu email được cấp quyền, mã OTP đã được gửi.",
        "success",
      );
    } catch (error) {
      showWikiToast(wikiErrorMessage(error, "Không thể gửi OTP."));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (authBusy || resendSecondsRemaining > 0) {
      return;
    }

    const normalizedEmail = normalizeEmailInput(email);
    const emailError = emailValidationMessage(normalizedEmail);
    if (emailError) {
      showWikiToast(emailError);
      return;
    }

    dismissWikiToasts();
    setEmail(normalizedEmail);
    setAuthBusy(true);
    try {
      const result = await apiRequest<OtpResponse>("/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      setOtp("");
      setOtpRequested(true);
      startResendCooldown(result.resendAvailableInSeconds);
      showWikiToast(
        result.devCode
          ? `Đã tạo OTP môi trường dev: ${result.devCode}`
          : "Nếu email được cấp quyền, mã OTP đã được gửi lại.",
        "success",
      );
    } catch (error) {
      showWikiToast(wikiErrorMessage(error, "Không thể gửi lại OTP."));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    dismissWikiToasts();
    const normalizedEmail = normalizeEmailInput(email);
    const emailError = emailValidationMessage(normalizedEmail);
    if (emailError) {
      showWikiToast(emailError);
      return;
    }
    const normalizedOtp = otp.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(normalizedOtp)) {
      showWikiToast("Mã OTP phải gồm 6 ký tự chữ và số.");
      return;
    }

    setEmail(normalizedEmail);
    setAuthBusy(true);
    try {
      const result = await apiRequest<{ user: WikiUser }>("/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, code: normalizedOtp }),
      });
      clearWikiQueryCache(queryClient);
      setOtp("");
      setOtpRequested(false);
      setResendAvailableAt(null);
      setResendSecondsRemaining(0);
      showWikiToast("Đăng nhập thành công vào Lumiere Explorer.", "success");
      onAuthenticated(result.user);
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onSessionEnded("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể xác nhận OTP."));
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleBackToEmail = () => {
    dismissWikiToasts();
    setOtpRequested(false);
    setOtp("");
    setResendAvailableAt(null);
    setResendSecondsRemaining(0);
  };

  return {
    email,
    setEmail,
    otp,
    setOtp,
    otpRequested,
    authBusy,
    resendSecondsRemaining,
    handleRequestOtp,
    handleResendOtp,
    handleVerifyOtp,
    handleBackToEmail,
    resetOtp,
  };
}
