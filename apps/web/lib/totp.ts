"use client";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export type TotpAlgorithm = "SHA-1" | "SHA-256" | "SHA-512";

export type TotpConfig = {
  secretBytes: Uint8Array;
  issuer: string | null;
  account: string | null;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
};

export type TotpParseResult =
  | { ok: true; config: TotpConfig }
  | { ok: false; error: string };

const DEFAULT_ALGORITHM: TotpAlgorithm = "SHA-1";
const DEFAULT_DIGITS = 6;
const DEFAULT_PERIOD = 30;
const MIN_PERIOD_SECONDS = 5;
const MAX_PERIOD_SECONDS = 300;

export function decodeBase32(input: string): Uint8Array | null {
  const normalized = input.replace(/[\s-]/g, "").replace(/=+$/u, "").toUpperCase();
  if (normalized.length < 2) {
    return null;
  }
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const char of normalized) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) {
      return null;
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(output);
}

function parsePositiveInt(raw: string | null, fallback: number) {
  if (raw === null || raw === "") {
    return fallback;
  }
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : Number.NaN;
}

export function parseTotpInput(input: string): TotpParseResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: "Vui lòng nhập secret hoặc URI otpauth://." };
  }

  if (!trimmed.toLowerCase().startsWith("otpauth://")) {
    const secretBytes = decodeBase32(trimmed);
    if (!secretBytes || secretBytes.length === 0) {
      return { ok: false, error: "Secret không hợp lệ. Dùng ký tự Base32 (A–Z, 2–7)." };
    }
    return {
      ok: true,
      config: {
        secretBytes,
        issuer: null,
        account: null,
        algorithm: DEFAULT_ALGORITHM,
        digits: DEFAULT_DIGITS,
        period: DEFAULT_PERIOD,
      },
    };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, error: "URI otpauth:// không hợp lệ." };
  }
  if (url.hostname.toLowerCase() !== "totp") {
    return { ok: false, error: "Chỉ hỗ trợ URI otpauth://totp/." };
  }

  const secret = url.searchParams.get("secret");
  const secretBytes = secret ? decodeBase32(secret) : null;
  if (!secretBytes || secretBytes.length === 0) {
    return { ok: false, error: "URI thiếu secret hoặc secret Base32 không hợp lệ." };
  }

  const account = decodeURIComponent(url.pathname.replace(/^\/+/u, "")).trim() || null;

  const algorithmRaw = (url.searchParams.get("algorithm") ?? DEFAULT_ALGORITHM).toUpperCase().replace(/^(SHA)(\d)/u, "$1-$2");
  const algorithm = (["SHA-1", "SHA-256", "SHA-512"] as const).find((candidate) => candidate === algorithmRaw)
    ?? null;
  if (!algorithm) {
    return { ok: false, error: "Thuật toán không hỗ trợ. Chỉ hỗ trợ SHA-1, SHA-256, SHA-512." };
  }

  const digits = parsePositiveInt(url.searchParams.get("digits"), DEFAULT_DIGITS);
  if (!Number.isInteger(digits) || digits < 6 || digits > 8) {
    return { ok: false, error: "Số chữ số phải từ 6 đến 8." };
  }

  const period = parsePositiveInt(url.searchParams.get("period"), DEFAULT_PERIOD);
  if (!Number.isInteger(period) || period < MIN_PERIOD_SECONDS || period > MAX_PERIOD_SECONDS) {
    return { ok: false, error: `Chu kỳ phải từ ${MIN_PERIOD_SECONDS} đến ${MAX_PERIOD_SECONDS} giây.` };
  }

  const issuerParam = url.searchParams.get("issuer")?.trim() || null;
  const issuerLabel = account?.includes(":") ? account.split(":", 1)[0].trim() : null;
  const issuer = issuerParam ?? issuerLabel;
  const accountName = account?.includes(":") ? account.slice(account.indexOf(":") + 1).trim() : account;

  return {
    ok: true,
    config: {
      secretBytes,
      issuer,
      account: accountName,
      algorithm,
      digits,
      period,
    },
  };
}

export function totpTimeStep(nowMs: number, periodSeconds: number) {
  return Math.floor(nowMs / 1000 / periodSeconds);
}

export function totpRemainingSeconds(nowMs: number, periodSeconds: number) {
  const elapsed = Math.floor(nowMs / 1000) % periodSeconds;
  return periodSeconds - elapsed;
}

function counterToBuffer(timeStep: number): ArrayBuffer {
  const buffer = new ArrayBuffer(8);
  const view = new DataView(buffer);
  view.setUint32(4, timeStep >>> 0);
  view.setUint32(0, Math.floor(timeStep / 0x100000000));
  return buffer;
}

export async function generateTotpCode(config: TotpConfig, nowMs: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    config.secretBytes as unknown as BufferSource,
    { name: "HMAC", hash: { name: config.algorithm } },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, counterToBuffer(totpTimeStep(nowMs, config.period)));
  const bytes = new Uint8Array(signature);
  const offset = bytes[bytes.length - 1] & 0x0f;
  const binary =
    ((bytes[offset] & 0x7f) << 24)
    | ((bytes[offset + 1] & 0xff) << 16)
    | ((bytes[offset + 2] & 0xff) << 8)
    | (bytes[offset + 3] & 0xff);
  const modulus = 10 ** config.digits;
  return String(binary % modulus).padStart(config.digits, "0");
}
