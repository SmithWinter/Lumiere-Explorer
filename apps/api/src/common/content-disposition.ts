export type ContentDispositionType = "inline" | "attachment";

const FALLBACK_FILE_NAME = "download";

// Control characters (including CR/LF) must never reach a header value.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

function stripControlCharacters(value: string) {
  return value.replace(CONTROL_CHARACTERS, "");
}

/**
 * Plain ASCII name for clients that ignore `filename*`: diacritics are folded away and
 * anything that is unsafe inside a quoted-string (or that old clients would percent-decode) becomes `_`.
 */
function asciiFileName(fileName: string) {
  const folded = fileName
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
  const safe = folded.replace(/[^\x20-\x7e]|["\\/%;]/g, "_").trim();
  return safe.replace(/^\.+$/, "") || FALLBACK_FILE_NAME;
}

/** RFC 8187 `value-chars`: everything outside `attr-char` is percent-encoded as UTF-8. */
function encodeRfc8187(value: string) {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** Builds a Content-Disposition value following RFC 6266 with an RFC 8187 `filename*` extension. */
export function contentDisposition(type: ContentDispositionType, fileName: string) {
  const cleaned = stripControlCharacters(fileName).replace(/[\\/]/g, "_").trim() || FALLBACK_FILE_NAME;
  return `${type}; filename="${asciiFileName(cleaned)}"; filename*=UTF-8''${encodeRfc8187(cleaned)}`;
}
