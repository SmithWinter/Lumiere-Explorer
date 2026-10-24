// Relative imports with the .ts extension keep this file runnable by `node --test` (see test:unit).
import { ApiRequestError } from "./wiki-api.ts";
import { abortableSleep } from "./wiki-upload.ts";

/** Code of the 409 the server sends while another heavy operation holds the gate. */
export const OPERATION_BUSY_CODE = "OPERATION_BUSY";
export const OPERATION_BUSY_DELAYS_MS: readonly number[] = [5_000, 10_000, 20_000, 40_000];

export function isOperationBusyError(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 409 && error.code === OPERATION_BUSY_CODE;
}

export function operationBusyMessage(delayMs: number) {
  return `Máy chủ đang xử lý một thao tác nặng khác. Tự động thử lại sau ${Math.ceil(delayMs / 1000)} giây…`;
}

export type OperationBusyRetryOptions = {
  signal?: AbortSignal;
  delaysMs?: readonly number[];
  /** Called before each wait so the UI can tell the user why nothing happens. */
  onWaiting?: (delayMs: number) => void;
};

/** Runs `run`, repeating it with a growing pause for as long as the server answers that it is busy. */
export async function retryWhileOperationBusy<T>(run: () => Promise<T>, options: OperationBusyRetryOptions = {}): Promise<T> {
  const delays = options.delaysMs ?? OPERATION_BUSY_DELAYS_MS;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (!isOperationBusyError(error) || attempt >= delays.length) {
        throw error;
      }
      options.onWaiting?.(delays[attempt]);
      await abortableSleep(delays[attempt], options.signal);
    }
  }
}
