import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  decodeBase32,
  parseTotpInput,
  generateTotpCode,
  totpRemainingSeconds,
  totpTimeStep,
} from "./totp.ts";

const RFC_SHA1_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

// RFC 6238 Appendix B — SHA-1, T = 59s, 8 digits
const SHA1_VECTOR_AT_59S = "94287082";

describe("decodeBase32", () => {
  it("decodes the RFC secret and tolerates lowercase, spaces and padding", () => {
    const a = decodeBase32(RFC_SHA1_SECRET);
    const b = decodeBase32("gezdgnbvgy3tqojq  gezdgnbvgy3tqojq====");
    assert.deepEqual(Array.from(a ?? []), Array.from(b ?? []));
  });

  it("rejects non-Base32 characters and empty input", () => {
    assert.equal(decodeBase32("not-valid-019!"), null);
    assert.equal(decodeBase32(""), null);
  });
});

describe("parseTotpInput", () => {
  it("parses a bare Base32 secret with RFC defaults", () => {
    const result = parseTotpInput(RFC_SHA1_SECRET);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.config.algorithm, "SHA-1");
    assert.equal(result.config.digits, 6);
    assert.equal(result.config.period, 30);
    assert.equal(result.config.issuer, null);
  });

  it("parses an otpauth URI with metadata and options", () => {
    const result = parseTotpInput(
      "otpauth://totp/Acme:alice%40example.test?secret=JBSWY3DPEHPK3PXP&issuer=Acme&algorithm=SHA-256&digits=8&period=45",
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.config.issuer, "Acme");
    assert.equal(result.config.account, "alice@example.test");
    assert.equal(result.config.algorithm, "SHA-256");
    assert.equal(result.config.digits, 8);
    assert.equal(result.config.period, 45);
  });

  it("rejects malformed input", () => {
    for (const bad of [
      "",
      "otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP",
      "otpauth://totp/x",
      "otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&algorithm=MD5",
      "otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&digits=5",
      "otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&period=1",
      "!!!not-a-secret!!!",
    ]) {
      assert.equal(parseTotpInput(bad).ok, false, bad.slice(0, 32));
    }
  });
});

describe("totp time helpers", () => {
  it("computes time step and remaining seconds from Unix time", () => {
    assert.equal(totpTimeStep(59_000, 30), 1);
    assert.equal(totpTimeStep(60_000, 30), 2);
    assert.equal(totpRemainingSeconds(0, 30), 30);
    assert.equal(totpRemainingSeconds(29_000, 30), 1);
    assert.equal(totpRemainingSeconds(30_000, 30), 30);
  });
});

describe("generateTotpCode", () => {
  it("produces the RFC 6238 SHA-1 code for T = 59s", async () => {
    const parsed = parseTotpInput(RFC_SHA1_SECRET);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    const code = await generateTotpCode({ ...parsed.config, digits: 8 }, 59_000);
    assert.equal(code, SHA1_VECTOR_AT_59S);
  });

  it("produces the RFC 6238 SHA-256 code for T = 59s", async () => {
    // RFC 6238 uses a 32-byte key for SHA-256
    const sha256Secret = decodeBase32("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA");
    assert.ok(sha256Secret);
    const code = await generateTotpCode(
      { secretBytes: sha256Secret, issuer: null, account: null, algorithm: "SHA-256", digits: 8, period: 30 },
      59_000,
    );
    assert.equal(code, "46119246");
  });
});
