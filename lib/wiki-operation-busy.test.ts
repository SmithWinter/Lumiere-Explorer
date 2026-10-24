import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ApiRequestError } from "./wiki-api.ts";
import { isOperationBusyError, retryWhileOperationBusy } from "./wiki-operation-busy.ts";

const busy = () => new ApiRequestError("Máy chủ đang bận.", 409, "OPERATION_BUSY");

describe("retryWhileOperationBusy", () => {
  it("repeats the call while the server is busy and reports each wait", async () => {
    let calls = 0;
    const waits: number[] = [];

    const result = await retryWhileOperationBusy(async () => {
      calls += 1;
      if (calls < 3) {
        throw busy();
      }
      return "done";
    }, { delaysMs: [1, 2, 3], onWaiting: (delay) => waits.push(delay) });

    assert.equal(result, "done");
    assert.deepEqual(waits, [1, 2]);
  });

  it("throws the busy error once every wait is used", async () => {
    let calls = 0;

    await assert.rejects(retryWhileOperationBusy(async () => {
      calls += 1;
      throw busy();
    }, { delaysMs: [1, 1] }), (error: unknown) => isOperationBusyError(error));
    assert.equal(calls, 3);
  });

  it("does not retry other errors, including other 409 conflicts", async () => {
    let calls = 0;

    await assert.rejects(retryWhileOperationBusy(async () => {
      calls += 1;
      throw new ApiRequestError("Trùng tên.", 409, "WIKI_UPLOAD_CONFLICT");
    }, { delaysMs: [1] }));
    assert.equal(calls, 1);
  });
});
