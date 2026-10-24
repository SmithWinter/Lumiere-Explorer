import assert from "node:assert/strict";
import { test } from "node:test";

import {
  allocateNextFlowTitle,
  MAX_FLOW_TITLE_LENGTH,
  normalizeFlowTitle,
} from "./flow-title";

test("keeps a free title trimmed and records its normalized key", () => {
  const usedTitles = new Set<string>();

  assert.equal(allocateNextFlowTitle("  Flow A  ", usedTitles), "Flow A");
  assert.deepEqual([...usedTitles], ["flow a"]);
});

test("starts a copied title at number two when the global title is taken", () => {
  const usedTitles = new Set([normalizeFlowTitle("Flow A")]);

  assert.equal(allocateNextFlowTitle("Flow A", usedTitles), "Flow A 2");
});

test("skips occupied suffixes and compares case and whitespace-insensitively", () => {
  const usedTitles = new Set([
    normalizeFlowTitle("Flow A"),
    normalizeFlowTitle(" flow a 2 "),
    normalizeFlowTitle("Flow A 4"),
  ]);

  assert.equal(allocateNextFlowTitle("Flow A", usedTitles), "Flow A 3");
});

test("increments separately for multiple clones in one paste", () => {
  const usedTitles = new Set([normalizeFlowTitle("Flow A")]);

  assert.equal(allocateNextFlowTitle("Flow A", usedTitles), "Flow A 2");
  assert.equal(allocateNextFlowTitle("Flow A", usedTitles), "Flow A 3");
});

test("keeps an existing numeric suffix as part of the old title", () => {
  const usedTitles = new Set([normalizeFlowTitle("Flow A 2")]);

  assert.equal(allocateNextFlowTitle("Flow A 2", usedTitles), "Flow A 2 2");
});

test("keeps a numbered title within the existing 120-character limit", () => {
  const title = "A".repeat(MAX_FLOW_TITLE_LENGTH);
  const usedTitles = new Set([normalizeFlowTitle(title)]);

  const copiedTitle = allocateNextFlowTitle(title, usedTitles);

  assert.equal(copiedTitle.length, MAX_FLOW_TITLE_LENGTH);
  assert.equal(copiedTitle.endsWith(" 2"), true);
});
