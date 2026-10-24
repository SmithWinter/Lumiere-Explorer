import assert from "node:assert/strict";
import { test } from "node:test";

import { contentDisposition } from "./content-disposition";

test("emits an ASCII fallback and an RFC 8187 name for Vietnamese file names", () => {
  const value = contentDisposition("attachment", "Quy trình đào tạo.pdf");
  assert.equal(
    value,
    `attachment; filename="Quy trinh dao tao.pdf"; filename*=UTF-8''Quy%20tr%C3%ACnh%20%C4%91%C3%A0o%20t%E1%BA%A1o.pdf`,
  );
  assert.equal(decodeURIComponent(value.split("filename*=UTF-8''")[1]), "Quy trình đào tạo.pdf");
});

test("neutralises quotes, backslashes and percent signs in the quoted name", () => {
  const value = contentDisposition("inline", 'a"b\\c%d;e.txt');
  assert.match(value, /^inline; filename="a_b_c_d_e\.txt"; /);
  assert.match(value, /filename\*=UTF-8''a%22b_c%25d%3Be\.txt$/);
});

test("drops CR and LF so headers cannot be split", () => {
  const value = contentDisposition("attachment", "evil\r\nSet-Cookie: x=1.txt");
  assert.equal(/[\r\n]/.test(value), false);
  assert.match(value, /filename="evilSet-Cookie: x=1\.txt"/);
});

test("percent-encodes the characters RFC 8187 reserves", () => {
  assert.match(contentDisposition("attachment", "it's (1)*.txt"), /filename\*=UTF-8''it%27s%20%281%29%2A\.txt$/);
});

test("falls back to a generic name when nothing usable remains", () => {
  assert.equal(
    contentDisposition("attachment", "\r\n"),
    `attachment; filename="download"; filename*=UTF-8''download`,
  );
  assert.match(contentDisposition("attachment", "../.."), /filename="\.\._\.\."/);
});
