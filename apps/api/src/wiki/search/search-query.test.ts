import assert from "node:assert/strict";
import { test } from "node:test";

import { candidateToSearchText, markdownToSearchText } from "./search-content";
import { toFtsQuery } from "./search-index.shared";

test("FTS query requires every term and treats the last term as a prefix", () => {
  assert.equal(toFtsQuery("Hướng Bản"), '"hướng" AND "bản"*');
  assert.equal(toFtsQuery("rollback x"), '"rollback" AND "x"');
  assert.equal(toFtsQuery("  ,;  "), '""');
});

test("FTS query lets a plain d match đ", () => {
  assert.equal(toFtsQuery("dang"), '("dang"* OR "đang"*)');
  assert.equal(toFtsQuery("đăng nhập"), '"đăng" AND "nhập"*');
  // Only the first three d characters of a term are expanded.
  const variants = toFtsQuery("dddd").replace(/[()]/g, "").split(" OR ");
  assert.equal(variants.length, 8);
});

test("FTS query strips quotes and FTS operators", () => {
  assert.equal(toFtsQuery('"a" OR b* NEAR(c)'), '"a" AND "or" AND "b" AND "near" AND "c"');
});

test("Markdown text keeps words and drops syntax and link targets", () => {
  const text = markdownToSearchText("# Tiêu đề\n- **Mục** một\n[liên kết](https://example.test/x) ![ảnh](a.png)\n```ts\nconst a = 1;\n```");
  assert.ok(text.includes("Tiêu đề"));
  assert.ok(text.includes("Mục một"));
  assert.ok(text.includes("liên kết"));
  assert.ok(!text.includes("https://example.test"));
  assert.ok(!text.includes("**"));
});

test("Archify text keeps labels and skips identifiers, styling and links", () => {
  const text = candidateToSearchText({
    meta: { title: "Quy trình", output: "flow.html" },
    nodes: [{ id: "node-1", label: "Duyệt", color: "blue", nodeId: "abc", href: "https://x.test" }],
  });
  assert.ok(text.includes("Quy trình"));
  assert.ok(text.includes("Duyệt"));
  assert.ok(!text.includes("node-1"));
  assert.ok(!text.includes("blue"));
  assert.ok(!text.includes("flow.html"));
  assert.ok(!text.includes("https://x.test"));
});
