export const UNKNOWN_LUMIERE_ERROR_MESSAGE = "Có vấn đề xảy ra, xin liên hệ admin.";
export const ARCHIFY_ZIP_ONLY_MESSAGE = "Tệp .archify phải là gói Archify hợp lệ.";

const FRIENDLY_ERROR_MESSAGES = [
  {
    pattern: /email\s+must\s+be\s+an\s+email/i,
    message: "Vui lòng nhập email hợp lệ (ví dụ: you@company.com).",
  },
  {
    pattern: /email\s+(?:should\s+not\s+be\s+empty|must\s+not\s+be\s+empty)/i,
    message: "Vui lòng nhập email công việc.",
  },
  {
    pattern: /email\s+must\s+be\s+a\s+string/i,
    message: "Vui lòng nhập email hợp lệ (ví dụ: you@company.com).",
  },
  {
    pattern: /^file too large$/i,
    message: "Tệp tải lên vượt quá dung lượng cho phép.",
  },
  {
    pattern: /^(?:too many files|too many parts)$/i,
    message: "Tệp tải lên có quá nhiều phần.",
  },
  {
    pattern: /^unexpected file field/i,
    message: "Tệp tải lên không đúng định dạng dữ liệu.",
  },
  {
    pattern: /^multipart:/i,
    message: "Dữ liệu tải lên không hợp lệ. Vui lòng thử lại.",
  },
];

const VIETNAMESE_MESSAGE_PATTERN = /[À-ỹĐđ]/;

// The parameter is part of the callers' contract (wikiErrorMessage passes it) but the
// result always falls back to the generic message; kept so call sites stay unchanged.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function normalizeWikiErrorMessage(message: unknown, fallback = UNKNOWN_LUMIERE_ERROR_MESSAGE) {
  if (typeof message !== "string" || !message.trim()) {
    return UNKNOWN_LUMIERE_ERROR_MESSAGE;
  }

  const normalized = message.trim();
  if (/^(bad request|validation failed)$/i.test(normalized)) {
    return UNKNOWN_LUMIERE_ERROR_MESSAGE;
  }

  const friendlyMessage = FRIENDLY_ERROR_MESSAGES.find(({ pattern }) => pattern.test(normalized))?.message;
  if (friendlyMessage) {
    return friendlyMessage;
  }

  return VIETNAMESE_MESSAGE_PATTERN.test(normalized)
    ? normalized
    : UNKNOWN_LUMIERE_ERROR_MESSAGE;
}

export function wikiErrorMessage(error: unknown, fallback: string) {
  return normalizeWikiErrorMessage(error instanceof Error ? error.message : undefined, fallback);
}

export function archifyUploadErrorMessage(error: unknown, fallback: string) {
  const message = wikiErrorMessage(error, fallback);
  return /zip|archify/i.test(message)
    ? ARCHIFY_ZIP_ONLY_MESSAGE
    : message;
}
