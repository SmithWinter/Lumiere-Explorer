import assert from "node:assert/strict";
import { test } from "node:test";

import {
  isSupportedArchifyUploadName,
  isSupportedFlowStorageKey,
  safeArchifyFileName,
} from "./flow-file-name";

test("accepts only .archify upload names, case-insensitively", () => {
  assert.equal(isSupportedArchifyUploadName("flow.archify"), true);
  assert.equal(isSupportedArchifyUploadName("FLOW.ARCHIFY"), true);
  assert.equal(isSupportedArchifyUploadName("flow.zip"), false);
  assert.equal(isSupportedArchifyUploadName("flow.tar"), false);
});

test("normalizes a safe uploaded archive name to the .archify suffix", () => {
  assert.equal(safeArchifyFileName("folder\\Flow.ARCHIFY"), "Flow.archify");
  assert.equal(safeArchifyFileName(" .archify "), "flow.archify");
  assert.equal(safeArchifyFileName("flow.zip"), null);
});

test("keeps legacy ZIP and new Archify storage keys readable", () => {
  assert.equal(isSupportedFlowStorageKey("legacy-flow.zip"), true);
  assert.equal(isSupportedFlowStorageKey("new-flow.archify"), true);
  assert.equal(isSupportedFlowStorageKey("../escape.archify"), false);
  assert.equal(isSupportedFlowStorageKey("nested/new-flow.archify"), false);
});
