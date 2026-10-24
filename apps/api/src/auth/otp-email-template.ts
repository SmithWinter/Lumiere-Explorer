import { appConfig } from "../config/app-config";

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "'": "&#39;",
  '"': "&quot;",
};

const OTP_EMAIL_SUBJECT = "Mã đăng nhập Lumiere Explorer của bạn";

export type OtpEmailTemplateInput = {
  code: string;
  expiresInMinutes: number;
  loginUrl?: string;
  logoUrl?: string;
};

export type OtpEmailTemplate = {
  subject: string;
  html: string;
  text: string;
};

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => HTML_ENTITIES[character] ?? character);
}

function validHttpUrl(value: string) {
  try {
    const url = new URL(value);
    if (!(["http:", "https:"] as string[]).includes(url.protocol)) {
      return undefined;
    }
    if (url.username || url.password) {
      return undefined;
    }
    return url;
  } catch {
    return undefined;
  }
}

export function normalizeLoginUrl(value: string | undefined) {
  if (!value?.trim()) {
    return undefined;
  }
  const origin = validHttpUrl(value.trim());
  return origin ? new URL("/explorer/login/", origin.origin).toString() : undefined;
}

export function resolveLoginUrl(frontendOrigin = appConfig().frontendOrigin) {
  const candidates = (frontendOrigin ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    const loginUrl = normalizeLoginUrl(candidate);
    if (loginUrl) {
      return loginUrl;
    }
  }

  return undefined;
}

export function normalizeBrandLogoUrl(value: string | undefined) {
  if (!value?.trim()) {
    return undefined;
  }
  const url = validHttpUrl(value.trim());
  return url?.toString();
}

export function resolveBrandLogoUrl(frontendOrigin = appConfig().frontendOrigin) {
  const candidates = (frontendOrigin ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    const origin = validHttpUrl(candidate);
    if (origin) {
      return new URL("/lumiere-explorer-logo.png", origin.origin).toString();
    }
  }

  return undefined;
}

export function renderOtpEmail(input: OtpEmailTemplateInput): OtpEmailTemplate {
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    throw new Error("OTP email code must contain exactly six letters or digits.");
  }
  if (!Number.isInteger(input.expiresInMinutes) || input.expiresInMinutes <= 0) {
    throw new Error("OTP email expiry must be a positive integer number of minutes.");
  }

  const loginUrl = normalizeLoginUrl(input.loginUrl);
  const logoUrl = normalizeBrandLogoUrl(input.logoUrl);
  const safeCode = escapeHtml(code);
  const safeLoginUrl = loginUrl ? escapeHtml(loginUrl) : undefined;
  const safeLogoUrl = logoUrl ? escapeHtml(logoUrl) : undefined;
  const expiryText = `Mã có hiệu lực trong ${input.expiresInMinutes} phút và chỉ dùng được một lần.`;
  const securityText = "Nếu bạn không yêu cầu mã này, hãy bỏ qua email. Không chia sẻ mã với bất kỳ ai.";
  const preheader = `Mã gồm 6 ký tự chữ và số, có hiệu lực trong ${input.expiresInMinutes} phút.`;
  const ctaHtml = safeLoginUrl
    ? `
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td align="center">
                      <a href="${safeLoginUrl}" style="display:inline-block;background-color:#6dd6ff;border:1px solid #6dd6ff;border-radius:11px;color:#061329;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:15px;font-weight:800;line-height:22px;padding:14px 24px;text-align:center;text-decoration:none;">Mở Lumiere Explorer&nbsp;&nbsp;→</a>
                    </td>
                  </tr>
                </table>`
    : "";
  const ctaText = loginUrl ? `Mở Lumiere Explorer: ${loginUrl}\n\n` : "";
  const logoHtml = safeLogoUrl
    ? `<img class="email-meta-logo" src="${safeLogoUrl}" width="172" height="57" alt="Lumiere Explorer" style="display:block;width:172px;height:57px;max-width:100%;border:0;" />`
    : `<div style="color:#f4f9ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:16px;font-weight:800;letter-spacing:0.12em;line-height:22px;text-transform:uppercase;">LUMIERE EXPLORER</div>`;
  const compactLogoHtml = safeLogoUrl
    ? `<img class="inner-logo" src="${safeLogoUrl}" width="148" height="49" alt="Lumiere Explorer" style="display:block;width:148px;height:49px;max-width:100%;border:0;" />`
    : `<div style="color:#f4f9ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:14px;font-weight:800;letter-spacing:0.11em;line-height:20px;text-transform:uppercase;">LUMIERE EXPLORER</div>`;

  const html = `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="color-scheme" content="light dark">
    <meta name="supported-color-schemes" content="light dark">
    <title>${escapeHtml(OTP_EMAIL_SUBJECT)}</title>
    <style>
      @media only screen and (max-width: 600px) {
        .email-gutter { padding: 16px 10px !important; }
        .email-window { width: 100% !important; }
        .email-chrome { padding-left: 14px !important; padding-right: 14px !important; }
        .window-title { font-size: 11px !important; }
        .email-meta { padding: 16px 18px !important; }
        .email-meta-logo { width: 112px !important; height: 48px !important; }
        .email-meta-copy { padding-left: 12px !important; }
        .email-meta-side { display: none !important; }
        .email-message { padding: 12px 10px 18px !important; }
        .message-sheet { width: 100% !important; }
        .email-content { padding: 28px 22px !important; }
        .inner-logo { width: 132px !important; height: 56px !important; }
        .email-title { font-size: 28px !important; line-height: 35px !important; }
        .otp-code { font-size: 34px !important; letter-spacing: 0.15em !important; }
        .email-footer { padding-left: 20px !important; padding-right: 20px !important; }
      }
      @media (prefers-color-scheme: dark) {
        .email-page { background-color: #050b1b !important; }
        .email-window, .message-sheet { background-color: #0b1730 !important; border-color: #21486b !important; }
        .email-chrome, .email-meta { background-color: #0a142a !important; }
        .email-message { background-color: #071126 !important; }
        .email-title, .email-body { color: #f4f9ff !important; }
        .email-muted, .email-footer { color: #a9c3da !important; }
        .otp-panel { background-color: #0b2b4a !important; border-color: #3ca8d2 !important; }
        .otp-code { color: #8de4ff !important; }
        .email-divider { border-color: #21486b !important; }
        .email-note { background-color: #0d203d !important; border-color: #315777 !important; }
      }
    </style>
  </head>
  <body style="margin:0;background-color:#050b1b;color:#f4f9ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
    <table role="presentation" class="email-page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#050b1b" style="width:100%;background-color:#050b1b;background-image:linear-gradient(rgba(109,214,255,0.06) 1px, transparent 1px),linear-gradient(90deg, rgba(109,214,255,0.06) 1px, transparent 1px);background-size:32px 32px;">
      <tr>
        <td class="email-gutter" align="center" style="padding:34px 16px;">
          <table role="presentation" class="email-window" width="720" cellpadding="0" cellspacing="0" border="0" bgcolor="#081329" style="width:100%;max-width:720px;background-color:#081329;border:1px solid #21486b;border-radius:20px;overflow:hidden;box-shadow:0 20px 48px rgba(0,0,0,0.28);">
            <tr>
              <td class="email-chrome" bgcolor="#111a2d" style="background-color:#111a2d;padding:13px 18px 12px;border-bottom:1px solid #223653;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td width="86" style="vertical-align:middle;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                        <td width="14" height="14" style="width:14px;height:14px;padding:0 6px 0 0;font-size:0;line-height:0;"><div style="width:14px;height:14px;background-color:#ff625f;border-radius:50%;font-size:0;line-height:0;">&nbsp;</div></td>
                        <td width="14" height="14" style="width:14px;height:14px;padding:0 6px 0 0;font-size:0;line-height:0;"><div style="width:14px;height:14px;background-color:#ffc043;border-radius:50%;font-size:0;line-height:0;">&nbsp;</div></td>
                        <td width="14" height="14" style="width:14px;height:14px;padding:0;font-size:0;line-height:0;"><div style="width:14px;height:14px;background-color:#35c759;border-radius:50%;font-size:0;line-height:0;">&nbsp;</div></td>
                      </tr></table>
                    </td>
                    <td class="window-title" align="center" style="vertical-align:middle;color:#b4c5d9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:13px;font-weight:700;line-height:18px;">Lumiere Explorer · Mã đăng nhập</td>
                    <td width="86" align="right" style="vertical-align:middle;color:#6f87a3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:18px;letter-spacing:0.18em;line-height:18px;">•••</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="email-meta" bgcolor="#0a142a" style="background-color:#0a142a;padding:18px 28px;border-bottom:1px solid #21486b;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td width="172" style="width:172px;vertical-align:middle;">${logoHtml}</td>
                    <td class="email-meta-copy" style="padding-left:18px;vertical-align:middle;">
                      <div style="color:#f4f9ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:14px;font-weight:800;letter-spacing:0.08em;line-height:20px;text-transform:uppercase;">LUMIERE EXPLORER</div>
                      <div style="color:#8da7c0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:13px;line-height:20px;">Xác thực đăng nhập · Email tự động</div>
                      <div style="color:#5d7894;font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace;font-size:11px;line-height:17px;">To: email công việc của bạn</div>
                    </td>
                    <td class="email-meta-side" align="right" style="vertical-align:middle;color:#6dd6ff;font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace;font-size:10px;font-weight:700;letter-spacing:0.15em;line-height:17px;text-transform:uppercase;">AUTH<br>OTP</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="email-message" bgcolor="#071126" style="background-color:#071126;padding:26px 32px 34px;">
                <table role="presentation" class="message-sheet" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0b1730" style="width:100%;background-color:#0b1730;border:1px solid #21486b;border-radius:16px;overflow:hidden;">
                  <tr><td style="height:3px;background-color:#6dd6ff;font-size:0;line-height:0;">&nbsp;</td></tr>
                  <tr>
                    <td class="email-content" style="padding:34px 42px 36px;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td width="172" style="width:172px;vertical-align:top;">${compactLogoHtml}</td>
                          <td align="right" style="vertical-align:top;color:#6dd6ff;font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace;font-size:10px;font-weight:700;letter-spacing:0.16em;line-height:16px;text-transform:uppercase;">AUTH / OTP<br><span style="color:#587593;font-size:9px;letter-spacing:0.12em;">wiki-explorer / secure access</span></td>
                        </tr>
                      </table>
                      <div style="margin-top:28px;color:#6dd6ff;font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace;font-size:11px;font-weight:700;letter-spacing:0.18em;line-height:16px;text-transform:uppercase;">01 / SIGN IN</div>
                      <h1 class="email-title" style="margin:12px 0 0;color:#f4f9ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:32px;font-weight:800;letter-spacing:-0.035em;line-height:40px;">Mã đăng nhập của bạn</h1>
                      <p class="email-body" style="margin:14px 0 0;color:#b3c8dc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:16px;line-height:25px;">Nhập mã này tại Lumiere Explorer để mở không gian tri thức của đội ngũ.</p>
                      <table role="presentation" class="otp-panel" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0b2b4a" style="width:100%;margin:30px 0 18px;background-color:#0b2b4a;border:1px solid #3ca8d2;border-radius:14px;">
                        <tr>
                          <td align="center" style="padding:18px 16px 22px;">
                            <div style="color:#77b9d3;font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace;font-size:10px;font-weight:700;letter-spacing:0.18em;line-height:16px;text-transform:uppercase;">MÃ DÙNG MỘT LẦN</div>
                            <div class="otp-code" style="color:#8de4ff;font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace;font-size:44px;font-weight:800;letter-spacing:0.2em;line-height:52px;padding-left:0;">${safeCode}</div>
                          </td>
                        </tr>
                      </table>
                      <p class="email-muted" style="margin:0;color:#a9c3da;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:14px;line-height:22px;">${escapeHtml(expiryText)}</p>
                      ${ctaHtml ? `<div style="margin-top:28px;">${ctaHtml}\n                      </div>` : ""}
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:30px;"><tr><td class="email-divider" style="border-top:1px solid #21486b;font-size:0;line-height:0;">&nbsp;</td></tr></table>
                      <table role="presentation" class="email-note" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0d203d" style="width:100%;margin-top:20px;background-color:#0d203d;border:1px solid #315777;border-radius:10px;">
                        <tr>
                          <td style="width:3px;background-color:#6dd6ff;font-size:0;line-height:0;">&nbsp;</td>
                          <td class="email-muted" style="padding:12px 14px;color:#a9c3da;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:13px;line-height:21px;">${escapeHtml(securityText)}</td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="email-footer" bgcolor="#081329" style="background-color:#081329;padding:18px 32px 22px;color:#7895af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:12px;line-height:19px;text-align:center;"><span style="color:#35c759;">●</span>&nbsp; Hệ thống đang hoạt động · Email được gửi tự động từ Lumiere Explorer.</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    "LUMIERE EXPLORER",
    "",
    "Mã đăng nhập của bạn",
    "",
    code,
    "",
    expiryText,
    "",
    ctaText.trimEnd(),
    securityText,
    "",
    "Email được gửi tự động từ Lumiere Explorer.",
  ].filter((line, index, lines) => !(line === "" && lines[index - 1] === ""))
    .join("\n");

  return { subject: OTP_EMAIL_SUBJECT, html, text };
}
