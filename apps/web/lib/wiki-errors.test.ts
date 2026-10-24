import assert from "node:assert/strict";
import { test } from "node:test";

import { apiErrorMessage } from "./wiki-api.ts";
import { UNKNOWN_LUMIERE_ERROR_MESSAGE, wikiErrorMessage } from "./wiki-errors.ts";

test("an action-specific fallback replaces a generic or untranslated error", () => {
  assert.equal(wikiErrorMessage(new Error(UNKNOWN_LUMIERE_ERROR_MESSAGE), "Không thể xoá tệp."), "Không thể xoá tệp.");
  assert.equal(wikiErrorMessage(new Error("Internal server error"), "Không thể xoá tệp."), "Không thể xoá tệp.");
  assert.equal(wikiErrorMessage("not an error", "Không thể xoá tệp."), "Không thể xoá tệp.");
});

test("a Vietnamese or translated server message wins over the fallback", () => {
  assert.equal(wikiErrorMessage(new Error("Thư mục không tồn tại."), "Không thể xoá tệp."), "Thư mục không tồn tại.");
  assert.equal(wikiErrorMessage(new Error("email must be an email"), "Không thể gửi OTP."), "Vui lòng nhập email hợp lệ (ví dụ: you@company.com).");
});

test("a failed response prefers the server text, then the status text, then the fallback", () => {
  assert.equal(apiErrorMessage({ message: "Tệp đã tồn tại." }, "Dự phòng.", 409), "Tệp đã tồn tại.");
  assert.equal(apiErrorMessage({ message: "Payload Too Large" }, "Dự phòng.", 413), "Tệp vượt quá dung lượng cho phép.");
  assert.equal(apiErrorMessage({ message: "Conflict" }, "Dự phòng.", 409), "Dự phòng.");
  assert.equal(apiErrorMessage(null, undefined, 500), UNKNOWN_LUMIERE_ERROR_MESSAGE);
});
