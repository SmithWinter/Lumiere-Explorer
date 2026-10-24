import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isSnippetWorthShowing, SNIPPET_MATCH_END, SNIPPET_MATCH_START, splitSearchSnippet } from "./wiki-search-snippet.ts";

const mark = (text: string) => `${SNIPPET_MATCH_START}${text}${SNIPPET_MATCH_END}`;

describe("splitSearchSnippet", () => {
  it("separates matched words from plain text", () => {
    assert.deepEqual(splitSearchSnippet(`Dùng ${mark("mã")} OTP để ${mark("đăng")} nhập`), [
      { text: "Dùng ", match: false },
      { text: "mã", match: true },
      { text: " OTP để ", match: false },
      { text: "đăng", match: true },
      { text: " nhập", match: false },
    ]);
  });

  it("keeps markup-looking text as plain text", () => {
    assert.deepEqual(splitSearchSnippet(`<b>${mark("x")}</b>`), [
      { text: "<b>", match: false },
      { text: "x", match: true },
      { text: "</b>", match: false },
    ]);
  });
});

describe("isSnippetWorthShowing", () => {
  it("hides snippets without a match or that only repeat the name", () => {
    assert.equal(isSnippetWorthShowing(undefined, "a.md"), false);
    assert.equal(isSnippetWorthShowing("a.md", "a.md"), false);
    assert.equal(isSnippetWorthShowing(mark("a.md"), "a.md"), false);
  });

  it("shows snippets that match the content or the Folder path", () => {
    assert.equal(isSnippetWorthShowing(`Kiểm tra ${mark("rollback")}`, "release.archify"), true);
  });
});
