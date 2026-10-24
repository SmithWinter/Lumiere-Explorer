import { HttpException } from "@nestjs/common";

/** Client errors that mean the uploaded bytes themselves cannot be used, so retrying the same file is pointless. */
const INVALID_FILE_STATUSES: ReadonlySet<number> = new Set([400, 413, 415, 422]);

/**
 * Marks a rejection as caused by the file content. Resumable upload sessions are
 * released for these errors and kept for every other failure, so the client can
 * retry without uploading the file again.
 */
export class InvalidUploadFileException extends HttpException {
  constructor(response: string | object, status: number) {
    super(response, status);
  }
}

/** Runs `operation` and reclassifies file-content rejections as {@link InvalidUploadFileException}. */
export async function rejectInvalidUpload<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw asInvalidUpload(error);
  }
}

export function asInvalidUpload(error: unknown) {
  if (error instanceof HttpException && !(error instanceof InvalidUploadFileException) && INVALID_FILE_STATUSES.has(error.getStatus())) {
    return new InvalidUploadFileException(error.getResponse(), error.getStatus());
  }
  return error;
}
