import assert from "node:assert/strict";
import test from "node:test";

import {
  normalizeLoginUrl,
  normalizeBrandLogoUrl,
  renderOtpEmail,
  resolveBrandLogoUrl,
  resolveLoginUrl,
} from "./otp-email-template";

test("renders a readable HTML and plain-text OTP email", () => {
  const template = renderOtpEmail({
    code: "A8K4M2",
    expiresInMinutes: 10,
    loginUrl: "https://lumiere.example.com/explorer/login/?source=email",
    logoUrl: "https://assets.example.com/brand/logo.png?cache=1",
  });

  assert.equal(template.subject, "Mã đăng nhập Lumiere Explorer của bạn");
  assert.match(template.html, /LUMIERE EXPLORER/);
  assert.match(template.html, /class="email-window"/);
  assert.match(template.html, /Lumiere Explorer · Mã đăng nhập/);
  assert.equal((template.html.match(/width="14" height="14"/g) ?? []).length, 3);
  assert.equal((template.html.match(/border-radius:50%/g) ?? []).length, 3);
  assert.match(template.html, /To: email công việc của bạn/);
  assert.match(template.html, /AUTH \/ OTP/);
  assert.match(template.html, /background-color:#0b1730/);
  assert.match(template.html, /MÃ DÙNG MỘT LẦN/);
  assert.match(template.html, /class="email-note"/);
  assert.match(template.html, /Mở Lumiere Explorer/);
  assert.match(template.html, /Lumiere Explorer/);
  assert.match(template.html, /A8K4M2/);
  assert.match(template.html, /Mã có hiệu lực trong 10 phút và chỉ dùng được một lần\./);
  assert.match(template.html, /href="https:\/\/lumiere\.example\.com\/explorer\/login\/"/);
  assert.match(template.text, /A8K4M2/);
  assert.match(template.text, /Mở Lumiere Explorer: https:\/\/lumiere\.example\.com\/explorer\/login\//);
  assert.match(template.html, /<img\b[^>]+src="https:\/\/assets\.example\.com\/brand\/logo\.png\?cache=1"/i);
  assert.match(template.html, /alt="Lumiere Explorer"/);
  assert.doesNotMatch(template.html, /<script\b/i);
  assert.doesNotMatch(template.html, /—|\bMVP\b|\bbeta\b|\bversion\b/i);
});

test("only resolves safe public login origins", () => {
  assert.equal(
    resolveLoginUrl("ftp://invalid.example, https://lumiere.example.com/ignored-path"),
    "https://lumiere.example.com/explorer/login/",
  );
  assert.equal(
    resolveBrandLogoUrl("ftp://invalid.example, https://lumiere.example.com/ignored-path"),
    "https://lumiere.example.com/lumiere-explorer-logo.png",
  );
  assert.equal(normalizeLoginUrl("javascript:alert(1)"), undefined);
  assert.equal(normalizeBrandLogoUrl("javascript:alert(1)"), undefined);
  assert.equal(normalizeLoginUrl("https://user:password@lumiere.example.com"), undefined);
  assert.equal(normalizeBrandLogoUrl("https://user:password@lumiere.example.com/logo.png"), undefined);
  assert.equal(normalizeLoginUrl(""), undefined);
  assert.equal(normalizeBrandLogoUrl(""), undefined);
});

test("keeps a text-only brand fallback when no public logo URL is available", () => {
  const template = renderOtpEmail({ code: "A8K4M2", expiresInMinutes: 10 });
  assert.match(template.html, /LUMIERE EXPLORER/);
  assert.doesNotMatch(template.html, /<img\b/i);
});

test("rejects malformed OTP template input", () => {
  assert.throws(
    () => renderOtpEmail({ code: "A8K4M", expiresInMinutes: 10 }),
    /exactly six letters or digits/,
  );
  assert.throws(
    () => renderOtpEmail({ code: "A8K4M2", expiresInMinutes: 0 }),
    /positive integer/,
  );
});
