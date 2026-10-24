import assert from "node:assert/strict";
import { test } from "node:test";

import { ConflictException } from "@nestjs/common";

import {
  EXPENSIVE_OPERATION_BUSY_CODE,
  EXPENSIVE_OPERATION_CONFLICT_MESSAGE,
  ExpensiveOperationGate,
} from "./expensive-operation-gate";

test("rejects concurrent operations with a stable conflict response", () => {
  const gate = new ExpensiveOperationGate();
  const release = gate.enter();

  assert.throws(
    () => gate.enter(),
    (error: unknown) => error instanceof ConflictException
      && error.getStatus() === 409
      && error.message === EXPENSIVE_OPERATION_CONFLICT_MESSAGE
      && (error.getResponse() as { code?: string }).code === EXPENSIVE_OPERATION_BUSY_CODE,
  );

  release();
  const nextRelease = gate.enter();
  nextRelease();
});

test("releases the operation after a failing guarded section", () => {
  const gate = new ExpensiveOperationGate();

  try {
    const release = gate.enter();
    try {
      throw new Error("operation failed");
    } finally {
      release();
    }
  } catch (error) {
    assert.equal((error as Error).message, "operation failed");
  }

  const release = gate.enter();
  release();
  release();
});
