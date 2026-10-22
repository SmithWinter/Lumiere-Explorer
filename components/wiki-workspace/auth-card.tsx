"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowClockwise,
  EnvelopeSimple,
  LockKey,
  SpinnerGap,
} from "@phosphor-icons/react";
import { useEffect, useState, type FormEvent } from "react";

type AuthCardProps = {
  email: string;
  setEmail: (value: string) => void;
  otp: string;
  setOtp: (value: string) => void;
  otpRequested: boolean;
  busy: boolean;
  resendSecondsRemaining: number;
  onRequestOtp: (event: FormEvent<HTMLFormElement>) => void;
  onVerifyOtp: (event: FormEvent<HTMLFormElement>) => void;
  onResendOtp: () => void;
  onBack: () => void;
};

function formatLockscreenDate(date: Date) {
  const value = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);

  return value.charAt(0).toLocaleUpperCase("vi-VN") + value.slice(1);
}

function formatLockscreenTime(date: Date) {
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function AuthCard({
  email,
  setEmail,
  otp,
  setOtp,
  otpRequested,
  busy,
  resendSecondsRemaining,
  onRequestOtp,
  onVerifyOtp,
  onResendOtp,
  onBack,
}: AuthCardProps) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const updateClock = () => setNow(new Date());
    updateClock();
    const intervalId = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <div className="mac-lockscreen">
      <div className="mac-lockscreen-wallpaper" aria-hidden="true" />
      <div className="mac-lockscreen-vignette" aria-hidden="true" />

      <main className="mac-lockscreen-stage">
        <div className="mac-lockscreen-clock" aria-label="Thời gian hiện tại">
          <time dateTime={now?.toISOString()}>{now ? formatLockscreenTime(now) : "--:--"}</time>
          <span>{now ? formatLockscreenDate(now) : "Đang cập nhật ngày"}</span>
        </div>

        <section className="mac-lockscreen-auth" aria-labelledby="wiki-auth-title">
          <div className="mac-lockscreen-avatar-wrap">
            <span className="mac-lockscreen-avatar-halo" aria-hidden="true" />
            <Image
              className="mac-lockscreen-avatar"
              src="/lumiere-explorer-icon.png"
              alt="Lumiere Explorer"
              width={104}
              height={104}
              priority
            />
          </div>

          <h1 id="wiki-auth-title">Lumiere Explorer</h1>

          {otpRequested ? (
            <form key="otp" className="mac-lockscreen-form" onSubmit={onVerifyOtp} noValidate>
              <div className="mac-lockscreen-field">
                <label className="sr-only" htmlFor="mac-lockscreen-otp">Mã OTP 6 ký tự chữ và số</label>
                <div className="mac-lockscreen-entry-row">
                  <div className="mac-lockscreen-input-shell">
                    <LockKey size={20} weight="duotone" aria-hidden="true" />
                    <input
                      id="mac-lockscreen-otp"
                      autoFocus
                      value={otp}
                      onChange={(event) => setOtp(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
                      inputMode="text"
                      autoCapitalize="characters"
                      autoComplete="one-time-code"
                      pattern="[A-Za-z0-9]{6}"
                      placeholder="Mã OTP 6 ký tự chữ và số"
                      maxLength={6}
                      required
                      aria-label="Mã OTP"
                    />
                  </div>
                  <button
                    className="mac-lockscreen-submit"
                    type="submit"
                    disabled={busy || otp.length !== 6}
                    aria-label="Xác nhận và vào Lumiere Explorer"
                    title="Xác nhận và vào Lumiere Explorer"
                  >
                    {busy ? <SpinnerGap className="wiki-spin" size={20} aria-hidden="true" /> : <ArrowRight size={22} weight="bold" aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <div className="mac-lockscreen-otp-actions">
                <button
                  className="mac-lockscreen-back"
                  type="button"
                  onClick={onBack}
                  disabled={busy}
                  aria-label="Dùng email khác"
                  title="Dùng email khác"
                >
                  <ArrowLeft size={18} weight="bold" aria-hidden="true" />
                </button>
                <button
                  className="mac-lockscreen-resend"
                  type="button"
                  onClick={onResendOtp}
                  disabled={busy || resendSecondsRemaining > 0}
                  aria-label={resendSecondsRemaining > 0 ? `Gửi lại mã sau ${resendSecondsRemaining} giây` : "Gửi lại mã"}
                  title={resendSecondsRemaining > 0 ? `Gửi lại mã sau ${resendSecondsRemaining} giây` : "Gửi lại mã"}
                >
                  {busy ? <SpinnerGap className="wiki-spin" size={17} aria-hidden="true" /> : <ArrowClockwise size={17} weight="bold" aria-hidden="true" />}
                  <span>{resendSecondsRemaining > 0 ? `Gửi lại mã (${resendSecondsRemaining}s)` : "Gửi lại mã"}</span>
                </button>
              </div>
            </form>
          ) : (
            <form key="email" className="mac-lockscreen-form" onSubmit={onRequestOtp} noValidate>
              <div className="mac-lockscreen-field">
                <label className="sr-only" htmlFor="mac-lockscreen-email">Email công việc</label>
                <div className="mac-lockscreen-entry-row">
                  <div className="mac-lockscreen-input-shell">
                    <EnvelopeSimple size={20} weight="duotone" aria-hidden="true" />
                    <input
                      id="mac-lockscreen-email"
                      autoFocus
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      type="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={254}
                      placeholder="Email công việc"
                      required
                      aria-label="Email công việc"
                    />
                  </div>
                  <button
                    className="mac-lockscreen-submit"
                    type="submit"
                    disabled={busy}
                    aria-label="Gửi mã OTP"
                    title="Gửi mã OTP"
                  >
                    {busy ? <SpinnerGap className="wiki-spin" size={20} aria-hidden="true" /> : <ArrowRight size={22} weight="bold" aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <p className="mac-lockscreen-hint">Mã có hiệu lực 10 phút và chỉ dùng được một lần.</p>
            </form>
          )}

          {!otpRequested ? (
            <Link className="mac-lockscreen-home-button" href="/" aria-label="Về Setup Assistant">
              <ArrowLeft size={15} weight="bold" aria-hidden="true" />
              Về Setup Assistant
            </Link>
          ) : null}
        </section>
      </main>
    </div>
  );
}
