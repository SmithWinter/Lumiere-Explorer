"use client";

import { Keyhole, Timer, Trash, WarningCircle } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import {
  generateTotpCode,
  parseTotpInput,
  totpRemainingSeconds,
  totpTimeStep,
  type TotpConfig,
} from "@/lib/totp";

type TotpPhase = "empty" | "active" | "copied";

type TotpSession = {
  config: TotpConfig;
  code: string;
  timeStep: number;
};

function sessionLabel(config: TotpConfig) {
  const parts = [config.issuer, config.account].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Secret tuỳ chỉnh";
}

export function WikiTotpTool() {
  const [phase, setPhase] = useState<TotpPhase>("empty");
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<TotpSession | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const sessionRef = useRef<TotpSession | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const clearSession = useCallback(() => {
    sessionRef.current = null;
    setSession(null);
    setPhase("empty");
    setRemaining(0);
    setBusy(false);
  }, []);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Cycle boundary watcher: compares time-step from the clock, not tick count,
  // so a throttled background tab still expires exactly at the boundary.
  useEffect(() => {
    if (phase === "empty" || !session) {
      return undefined;
    }
    const intervalId = window.setInterval(() => {
      const current = sessionRef.current;
      if (!current) {
        return;
      }
      const now = Date.now();
      setRemaining(totpRemainingSeconds(now, current.config.period));
      if (totpTimeStep(now, current.config.period) !== current.timeStep) {
        clearSession();
        setError("Mã đã hết hạn. Nhập secret để tạo mã mới.");
      }
    }, 500);
    return () => window.clearInterval(intervalId);
  }, [phase, session, clearSession]);

  // Safety net: wipe in-memory secret when the page is unloaded.
  useEffect(() => () => {
    sessionRef.current = null;
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseTotpInput(input);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const now = Date.now();
      const code = await generateTotpCode(parsed.config, now);
      const next: TotpSession = {
        config: parsed.config,
        code,
        timeStep: totpTimeStep(now, parsed.config.period),
      };
      setSession(next);
      sessionRef.current = next;
      setPhase("active");
      setRemaining(totpRemainingSeconds(now, parsed.config.period));
      setInput("");
    } catch {
      setError("Không thể tạo mã trên trình duyệt này. Cần hỗ trợ Web Crypto.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    const current = sessionRef.current;
    if (!current || phase !== "active") {
      return;
    }
    try {
      await navigator.clipboard.writeText(current.code);
      setPhase("copied");
    } catch {
      setError("Trình duyệt không cho phép copy. Hãy copy thủ công mã hiển thị.");
    }
  };

  const handleReset = () => {
    clearSession();
    setInput("");
    setError(null);
    inputRef.current?.focus();
  };

  const period = session?.config.period ?? 30;
  const progress = session ? remaining / period : 0;

  return (
    <section className="wiki-totp-tool" aria-label="TOTP One-Time Tool">
      <header className="wiki-totp-head">
        <div className="wiki-totp-title">
          <Keyhole size={20} weight="duotone" aria-hidden="true" />
          <strong>TOTP One-Time Tool</strong>
        </div>
        <p className="wiki-totp-hint">
          Mã được tạo ngay trong trình duyệt. Secret không được lưu, không gửi lên server,
          và biến mất khi chu kỳ mã đã copy kết thúc.
        </p>
      </header>

      {phase === "empty" ? (
        <form className="wiki-totp-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
          <label className="sr-only" htmlFor="wiki-totp-secret">Secret Base32 hoặc otpauth:// URI</label>
          <input
            id="wiki-totp-secret"
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Base32 secret hoặc otpauth://totp/…"
            aria-label="Secret Base32 hoặc otpauth:// URI"
          />
          <button className="wiki-totp-submit" type="submit" disabled={busy || !input.trim()}>
            {busy ? "Đang tạo…" : "Tạo mã"}
          </button>
        </form>
      ) : null}

      {session ? (
        <div className="wiki-totp-display" aria-live="polite">
          <div className="wiki-totp-meta">
            <span className="wiki-totp-issuer">{sessionLabel(session.config)}</span>
            <span className="wiki-totp-spec">
              {session.config.digits} số · {session.config.algorithm} · {session.config.period}s
            </span>
          </div>
          <div className="wiki-totp-code-row">
            <output className="wiki-totp-code" aria-label="Mã TOTP hiện tại">
              {session.code}
            </output>
            <div className="wiki-totp-timer" role="status" aria-label={`Còn ${remaining} giây`}>
              <Timer size={15} weight="bold" aria-hidden="true" />
              <span>{remaining}s</span>
              <span className="wiki-totp-timer-bar" aria-hidden="true">
                <span style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }} />
              </span>
            </div>
          </div>
          <div className="wiki-totp-actions">
            {phase === "active" ? (
              <button className="wiki-totp-copy" type="button" onClick={() => void handleCopy()}>
                Copy mã
              </button>
            ) : (
              <span className="wiki-totp-copied" role="status">Đã copy — mã tự huỷ khi hết chu kỳ</span>
            )}
            <button className="wiki-totp-reset" type="button" onClick={handleReset}>
              <Trash size={15} weight="bold" aria-hidden="true" />
              Xoá
            </button>
          </div>
          <p className="wiki-totp-note">
            <WarningCircle size={13} weight="bold" aria-hidden="true" />
            Tool tự xoá secret khỏi bộ nhớ; clipboard hệ điều hành có thể vẫn giữ mã đã copy.
          </p>
        </div>
      ) : null}

      {error ? <p className="wiki-totp-error" role="alert">{error}</p> : null}
    </section>
  );
}
