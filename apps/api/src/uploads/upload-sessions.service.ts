import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import type { Request } from "express";
import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

import { documentFileDefinitionForName } from "../common/document-file";
import { InvalidUploadFileException } from "../common/invalid-upload-file.exception";
import type { AuthUser } from "../common/types";
import { isSupportedArchifyUploadName } from "../wiki/files/archify/flow-file-name";
import type { CreateUploadDto } from "./create-upload.dto";
import { UploadAdmissionService } from "./upload-admission.service";
import {
  createUploadSessionFiles,
  readUploadSessionMeta,
  uploadSessionOffset,
  uploadSessionPaths,
  type UploadSessionMeta,
  type UploadSessionPaths,
} from "./upload-session-files";
import {
  MAX_UPLOAD_CHUNK_BODY_BYTES,
  UPLOAD_CHUNK_BYTES,
  UPLOAD_CHUNK_CONTENT_TYPE,
  UPLOAD_RESULT_RETENTION_MS,
  type UploadKind,
} from "./upload-policy";

const SESSION_NOT_FOUND_MESSAGE = "Không tìm thấy phiên upload.";
const MAX_REMEMBERED_RESULTS = 500;

export class UploadOffsetConflictException extends ConflictException {
  constructor(readonly offset: number, message = "Vị trí upload không khớp với dữ liệu máy chủ đã nhận.") {
    super({ code: "UPLOAD_OFFSET_MISMATCH", message, offset });
  }
}

/** The client dropped the connection mid-chunk; the bytes received so far are kept and nobody is left to answer. */
export class UploadClientAbortedError extends Error {
  constructor() {
    super("Client closed the upload connection.");
    this.name = "UploadClientAbortedError";
  }
}

class ChunkOverflowError extends Error {
  constructor(readonly exceedsFile: boolean) {
    super(exceedsFile ? "Chunk exceeds the declared upload size." : "Chunk exceeds the maximum body size.");
    this.name = "ChunkOverflowError";
  }
}

type ActiveWriter = {
  controller: AbortController;
  finished: Promise<void>;
  markFinished: () => void;
};

type RememberedResult = {
  ownerId: string;
  result: unknown;
  expiresAt: number;
};

/**
 * A claim on a completed upload while a business operation uses it. While the
 * lease is held the session is not deleted by release requests or cleanup.
 */
export type UploadLease = {
  file: Express.Multer.File;
  /** Operation committed: the session is deleted when `afterSuccess` is "release", otherwise kept. */
  succeed(result?: unknown): Promise<void>;
  /** Operation failed: the session is deleted only when the file content itself was rejected. */
  fail(error: unknown): Promise<void>;
};

export type UploadConsumeOptions = {
  kinds: readonly UploadKind[];
  afterSuccess: "keep" | "release";
  /** Replay the result to a retry after the session is gone. Defaults to true when the session is released. */
  remember?: boolean;
};

export type UploadSourceInput = UploadConsumeOptions & {
  uploadId?: string;
  file?: Express.Multer.File;
  missingFileMessage: string;
};

function normalizeUploadFileName(value: string) {
  const baseName = path.basename(value.replaceAll("\\", "/")).replace(/[\0\r\n]/g, "-").trim();
  if (!baseName) {
    throw new BadRequestException("Tên tệp upload không hợp lệ.");
  }
  return baseName;
}

function parseUploadOffset(header: string | string[] | undefined) {
  const value = Array.isArray(header) ? header[0] : header;
  if (typeof value !== "string" || !/^\d{1,16}$/.test(value)) {
    throw new BadRequestException("Header Upload-Offset phải là số nguyên không âm.");
  }
  return Number(value);
}

function parseContentLength(header: string | undefined) {
  if (header === undefined) {
    return undefined;
  }
  if (!/^\d{1,16}$/.test(header)) {
    throw new BadRequestException("Header Content-Length không hợp lệ.");
  }
  return Number(header);
}

function assertChunkContentType(header: string | undefined) {
  const mediaType = header?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== UPLOAD_CHUNK_CONTENT_TYPE) {
    throw new UnsupportedMediaTypeException(`Content-Type phải là ${UPLOAD_CHUNK_CONTENT_TYPE}.`);
  }
}

function isClientAbort(error: unknown) {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === "ECONNRESET" || code === "ERR_STREAM_PREMATURE_CLOSE" || (error instanceof Error && error.message === "aborted");
}

function describeSessionFile(meta: UploadSessionMeta, paths: UploadSessionPaths, size: number) {
  return {
    fieldname: "file",
    originalname: meta.fileName,
    encoding: "7bit",
    mimetype: "application/octet-stream",
    size,
    destination: path.dirname(paths.binPath),
    filename: path.basename(paths.binPath),
    path: paths.binPath,
  } as Express.Multer.File;
}

@Injectable()
export class UploadSessionsService {
  now: () => number = () => Date.now();

  private readonly leases = new Set<string>();
  private readonly writers = new Map<string, ActiveWriter>();
  private readonly remembered = new Map<string, RememberedResult>();

  constructor(private readonly admission: UploadAdmissionService) {}

  async create(user: AuthUser, input: CreateUploadDto) {
    const fileName = normalizeUploadFileName(input.fileName);
    if (input.kind === "archify" && !isSupportedArchifyUploadName(fileName)) {
      throw new BadRequestException("File Archify phải được tải lên dưới dạng .archify.");
    }
    if (input.kind === "document" && !documentFileDefinitionForName(fileName)) {
      throw new BadRequestException("Chỉ hỗ trợ tệp .pdf, .md, .markdown, .png, .jpg, .jpeg, .gif hoặc .webp.");
    }

    const uploadId = randomBytes(16).toString("hex");
    const paths = uploadSessionPaths(uploadId);
    if (!paths) {
      throw new Error("Generated upload id failed validation.");
    }
    const ticket = await this.admission.admit({
      key: uploadId,
      ownerId: user.id,
      kind: input.kind,
      fileName,
      sizeBytes: input.size,
    });
    try {
      await createUploadSessionFiles(paths, {
        ownerId: user.id,
        kind: input.kind,
        fileName,
        size: input.size,
        createdAt: new Date(this.now()).toISOString(),
      });
    } catch (error) {
      ticket.release();
      await rm(paths.jsonPath, { force: true }).catch(() => undefined);
      await rm(paths.binPath, { force: true }).catch(() => undefined);
      throw error;
    }
    if (input.size === 0) {
      ticket.release();
    }
    return { uploadId, chunkBytes: UPLOAD_CHUNK_BYTES, offset: 0 };
  }

  async describe(user: AuthUser, uploadId: string) {
    const { paths, meta } = await this.requireOwned(user, uploadId);
    const offset = await uploadSessionOffset(paths);
    if (offset === null) {
      throw new NotFoundException(SESSION_NOT_FOUND_MESSAGE);
    }
    return { offset, length: meta.size };
  }

  /**
   * Writes one chunk at the offset the client claims. The offset is compared with
   * the size of the data file, so a chunk that was cut off earlier is resumed from
   * exactly the bytes that reached the disk.
   */
  async append(user: AuthUser, uploadId: string, request: Request): Promise<number> {
    const claimedOffset = parseUploadOffset(request.headers["upload-offset"]);
    assertChunkContentType(request.headers["content-type"]);
    const declaredLength = parseContentLength(request.headers["content-length"]);
    const { paths, meta } = await this.requireOwned(user, uploadId);
    if (declaredLength !== undefined && declaredLength > MAX_UPLOAD_CHUNK_BODY_BYTES) {
      throw new PayloadTooLargeException("Mỗi lần gửi tối đa 8 MiB.");
    }

    // A client resuming after a dropped connection supersedes the writer the server still has open for it.
    const writer = await this.takeWriter(uploadId);
    try {
      const offset = await uploadSessionOffset(paths);
      if (offset === null) {
        throw new NotFoundException(SESSION_NOT_FOUND_MESSAGE);
      }
      if (writer.controller.signal.aborted || claimedOffset !== offset) {
        throw new UploadOffsetConflictException(offset);
      }
      if (declaredLength !== undefined && offset + declaredLength > meta.size) {
        throw new PayloadTooLargeException("Dữ liệu gửi lên vượt quá kích thước tệp đã khai báo.");
      }
      if (offset >= meta.size) {
        return offset;
      }
      await this.admission.readmit(uploadId, user.id, meta.size - offset, meta.kind);
      if (writer.controller.signal.aborted) {
        throw new UploadOffsetConflictException(offset);
      }
      return await this.writeChunk(request, paths, uploadId, meta, offset, writer);
    } finally {
      if (this.writers.get(uploadId) === writer) {
        this.writers.delete(uploadId);
      }
      writer.markFinished();
    }
  }

  async release(user: AuthUser, uploadId: string) {
    await this.requireOwned(user, uploadId);
    if (this.leases.has(uploadId)) {
      return;
    }
    await this.removeSession(uploadId);
  }

  /** Deletes the sessions an expired folder job was holding; sessions that are leased or owned by someone else are left alone. */
  async releaseOwned(ownerId: string, uploadIds: Iterable<string>) {
    await Promise.allSettled([...uploadIds].map(async (uploadId) => {
      const paths = uploadSessionPaths(uploadId);
      const meta = paths ? await readUploadSessionMeta(paths) : null;
      if (meta?.ownerId === ownerId && !this.leases.has(uploadId)) {
        await this.removeSession(uploadId);
      }
    }));
  }

  isLeased(uploadId: string) {
    return this.leases.has(uploadId);
  }

  /** Drops in-memory state for a session whose files are being deleted elsewhere. */
  forget(uploadId: string) {
    this.admission.release(uploadId);
    this.writers.get(uploadId)?.controller.abort();
  }

  async removeSession(uploadId: string) {
    this.forget(uploadId);
    const paths = uploadSessionPaths(uploadId);
    if (!paths) {
      return;
    }
    // Metadata goes first so a half-deleted session is never mistaken for a usable one.
    await rm(paths.jsonPath, { force: true }).catch(() => undefined);
    await rm(paths.binPath, { force: true }).catch(() => undefined);
  }

  /**
   * Uses either a multipart file or a completed upload session as the source of a
   * business operation, applying the session lease rules in the latter case.
   */
  async withUpload<T>(user: AuthUser, input: UploadSourceInput, work: (file: Express.Multer.File) => Promise<T>): Promise<T> {
    if (input.uploadId && input.file) {
      throw new BadRequestException("Chỉ gửi tệp hoặc mã upload, không gửi cả hai.");
    }
    if (input.uploadId) {
      return this.consume(user, input.uploadId, input, work);
    }
    if (!input.file) {
      throw new BadRequestException(input.missingFileMessage);
    }
    return work(input.file);
  }

  async consume<T>(user: AuthUser, uploadId: string, options: UploadConsumeOptions, work: (file: Express.Multer.File) => Promise<T>): Promise<T> {
    const replay = this.replayable(user, uploadId, options);
    if (replay) {
      return replay.result as T;
    }
    const lease = await this.acquire(user, uploadId, options);
    let result: T;
    try {
      result = await work(lease.file);
    } catch (error) {
      await lease.fail(error);
      throw error;
    }
    await lease.succeed(result);
    return result;
  }

  /** Validates ownership, kind and completeness of a session and takes its lease. */
  async acquire(user: AuthUser, uploadId: string, options: UploadConsumeOptions): Promise<UploadLease> {
    const { paths, meta } = await this.requireOwned(user, uploadId);
    if (!options.kinds.includes(meta.kind)) {
      throw new BadRequestException("Loại upload không khớp với thao tác này.");
    }
    const size = await uploadSessionOffset(paths);
    if (size === null) {
      throw new NotFoundException(SESSION_NOT_FOUND_MESSAGE);
    }
    if (size !== meta.size) {
      throw new UploadOffsetConflictException(size, "Upload chưa hoàn tất. Hãy gửi nốt phần còn lại.");
    }
    if (this.leases.has(uploadId)) {
      throw new ConflictException("Upload này đang được xử lý bởi một yêu cầu khác.");
    }
    this.leases.add(uploadId);

    let settled = false;
    const settle = async (release: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      try {
        if (release) {
          await this.removeSession(uploadId);
        }
      } finally {
        this.leases.delete(uploadId);
      }
    };
    return {
      file: describeSessionFile(meta, paths, size),
      succeed: async (result) => {
        if (options.afterSuccess === "release" && (options.remember ?? true)) {
          this.remember(user, uploadId, result);
        }
        await settle(options.afterSuccess === "release");
      },
      fail: (error) => settle(error instanceof InvalidUploadFileException),
    };
  }

  private replayable(user: AuthUser, uploadId: string, options: UploadConsumeOptions) {
    if (options.afterSuccess !== "release") {
      return undefined;
    }
    const entry = this.remembered.get(uploadId);
    if (!entry) {
      return undefined;
    }
    if (entry.expiresAt <= this.now()) {
      this.remembered.delete(uploadId);
      return undefined;
    }
    return entry.ownerId === user.id ? entry : undefined;
  }

  private remember(user: AuthUser, uploadId: string, result: unknown) {
    const now = this.now();
    for (const [key, entry] of this.remembered) {
      if (entry.expiresAt <= now) {
        this.remembered.delete(key);
      }
    }
    while (this.remembered.size >= MAX_REMEMBERED_RESULTS) {
      const oldest = this.remembered.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      this.remembered.delete(oldest);
    }
    this.remembered.set(uploadId, { ownerId: user.id, result, expiresAt: now + UPLOAD_RESULT_RETENTION_MS });
  }

  private async requireOwned(user: AuthUser, uploadId: string) {
    const paths = uploadSessionPaths(uploadId);
    if (!paths) {
      throw new BadRequestException("Mã upload không hợp lệ.");
    }
    const meta = await readUploadSessionMeta(paths);
    // Another admin's session is reported as missing so ids cannot be probed.
    if (!meta || meta.ownerId !== user.id) {
      throw new NotFoundException(SESSION_NOT_FOUND_MESSAGE);
    }
    return { paths, meta };
  }

  private async takeWriter(uploadId: string): Promise<ActiveWriter> {
    for (let previous = this.writers.get(uploadId); previous; previous = this.writers.get(uploadId)) {
      previous.controller.abort();
      await previous.finished;
    }
    let markFinished!: () => void;
    const finished = new Promise<void>((resolve) => {
      markFinished = resolve;
    });
    const writer: ActiveWriter = { controller: new AbortController(), finished, markFinished };
    this.writers.set(uploadId, writer);
    return writer;
  }

  private async writeChunk(
    request: Request,
    paths: UploadSessionPaths,
    uploadId: string,
    meta: UploadSessionMeta,
    offset: number,
    writer: ActiveWriter,
  ) {
    const remainingInFile = meta.size - offset;
    const maxBytes = Math.min(MAX_UPLOAD_CHUNK_BODY_BYTES, remainingInFile);
    let received = 0;
    const limiter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        received += chunk.length;
        if (received > maxBytes) {
          callback(new ChunkOverflowError(remainingInFile < MAX_UPLOAD_CHUNK_BODY_BYTES));
          return;
        }
        callback(null, chunk);
      },
    });
    const output = createWriteStream(paths.binPath, { flags: "r+", start: offset });

    let failure: unknown;
    try {
      await pipeline(request, limiter, output, { signal: writer.controller.signal });
    } catch (error) {
      failure = error;
      // The pipeline settles before the file handle does; wait so the size read below includes every flushed byte.
      await new Promise<void>((resolve) => {
        if (output.closed) {
          resolve();
        } else {
          output.once("close", () => resolve());
        }
      });
    }

    const after = (await uploadSessionOffset(paths).catch(() => null)) ?? offset;
    this.admission.touch(uploadId, Math.max(0, after - offset));
    if (after >= meta.size) {
      this.admission.release(uploadId);
    }

    if (!failure) {
      return after;
    }
    if (failure instanceof ChunkOverflowError) {
      throw new PayloadTooLargeException(failure.exceedsFile
        ? "Dữ liệu gửi lên vượt quá kích thước tệp đã khai báo."
        : "Mỗi lần gửi tối đa 8 MiB.");
    }
    if (writer.controller.signal.aborted) {
      throw new UploadOffsetConflictException(after);
    }
    if (failure instanceof HttpException) {
      throw failure;
    }
    if (isClientAbort(failure)) {
      throw new UploadClientAbortedError();
    }
    throw failure;
  }
}
