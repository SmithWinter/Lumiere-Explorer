import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import type { Response } from "express";
import { mkdir, statfs } from "node:fs/promises";

import { AuditService } from "../audit/audit.service";
import { wikiDataDirectory } from "../common/storage-path";
import { MAX_MARKDOWN_DOCUMENT_BYTES } from "../wiki/uploads/upload-limits";
import {
  MAX_ACTIVE_UPLOADS_GLOBAL,
  MAX_ACTIVE_UPLOADS_PER_ADMIN,
  UPLOAD_ACTIVE_WINDOW_MS,
  UPLOAD_DISK_HEADROOM_BYTES,
  UPLOAD_RETRY_AFTER_SECONDS,
  uploadSizeLimit,
  type UploadKind,
} from "./upload-policy";

export type UploadRejectionReason = "too_large" | "insufficient_storage" | "busy";

export class UploadAdmissionException extends HttpException {
  constructor(
    readonly reason: UploadRejectionReason,
    status: HttpStatus,
    code: string,
    message: string,
    private readonly retryAfterSeconds?: number,
  ) {
    super({ code, message }, status);
  }

  /** Copies the response headers the rejection requires (Retry-After) onto the outgoing response. */
  applyHeaders(response: Response) {
    if (this.retryAfterSeconds !== undefined) {
      response.setHeader("Retry-After", String(this.retryAfterSeconds));
    }
  }
}

export type UploadAdmissionRequest = {
  /** Upload id for a chunked session, or any unique key for a single-request upload. */
  key: string;
  ownerId: string;
  kind: UploadKind;
  fileName?: string;
  sizeBytes: number;
  /** Extra bytes tolerated over the kind limit, for transports that wrap the file (multipart framing). */
  overheadBytes?: number;
  /** Keep the slot until it is released explicitly, because one request carries the whole upload. */
  pinned?: boolean;
};

export type UploadTicket = {
  release(): void;
};

type Reservation = {
  ownerId: string;
  remainingBytes: number;
  lastActivityAt: number;
  pinned: boolean;
};

async function availableDiskBytes() {
  const directory = wikiDataDirectory();
  await mkdir(directory, { recursive: true });
  const stats = await statfs(directory);
  return stats.bavail * stats.bsize;
}

/**
 * Decides whether a new upload may start. Disk space is read before the
 * synchronous check-and-reserve step, so two requests arriving together cannot
 * both be admitted against the same free space or the same last slot.
 */
@Injectable()
export class UploadAdmissionService {
  /** Seams for tests; production uses the real filesystem and clock. */
  freeBytes: () => Promise<number> = availableDiskBytes;
  now: () => number = () => Date.now();

  private readonly reservations = new Map<string, Reservation>();

  constructor(private readonly audit: AuditService) {}

  async admit(request: UploadAdmissionRequest): Promise<UploadTicket> {
    try {
      const baseLimit = uploadSizeLimit(request.kind, request.fileName);
      if (request.sizeBytes > baseLimit + (request.overheadBytes ?? 0)) {
        throw new UploadAdmissionException(
          "too_large",
          HttpStatus.PAYLOAD_TOO_LARGE,
          "UPLOAD_TOO_LARGE",
          baseLimit === MAX_MARKDOWN_DOCUMENT_BYTES
            ? "Tệp Markdown không được vượt quá 2 MB."
            : "Tệp tải lên vượt quá dung lượng cho phép (512 MB).",
        );
      }
      await this.reserve(request.key, request.ownerId, request.sizeBytes, request.pinned ?? false);
      return { release: () => this.release(request.key) };
    } catch (error) {
      if (error instanceof UploadAdmissionException) {
        this.recordRejection(request, error);
      }
      throw error;
    }
  }

  /**
   * Re-admits a session that went idle and lost its slot, reserving only the
   * bytes still to come. A session that still holds its slot is simply refreshed.
   */
  async readmit(key: string, ownerId: string, remainingBytes: number, kind: UploadKind) {
    if (this.isActive(this.reservations.get(key))) {
      this.touch(key, 0);
      return;
    }
    try {
      await this.reserve(key, ownerId, remainingBytes, false);
    } catch (error) {
      if (error instanceof UploadAdmissionException) {
        this.recordRejection({ key, ownerId, kind, sizeBytes: remainingBytes }, error);
      }
      throw error;
    }
  }

  /** Records progress: refreshes the slot and shrinks the reserved space by what was written. */
  touch(key: string, writtenBytes: number) {
    const reservation = this.reservations.get(key);
    if (!reservation) {
      return;
    }
    reservation.lastActivityAt = this.now();
    reservation.remainingBytes = Math.max(0, reservation.remainingBytes - writtenBytes);
  }

  /** Returns the slot and reserved space; called on completion, release and expiry. */
  release(key: string) {
    this.reservations.delete(key);
  }

  activeCount(ownerId?: string) {
    this.prune();
    let count = 0;
    for (const reservation of this.reservations.values()) {
      if (ownerId === undefined || reservation.ownerId === ownerId) {
        count += 1;
      }
    }
    return count;
  }

  reservedBytes() {
    this.prune();
    let total = 0;
    for (const reservation of this.reservations.values()) {
      total += reservation.remainingBytes;
    }
    return total;
  }

  private async reserve(key: string, ownerId: string, reserveBytes: number, pinned: boolean) {
    const free = await this.freeBytes();
    // Everything below runs without awaiting, so check and reservation are one atomic step.
    this.prune();
    const reserved = this.reservedBytes();
    if (free - reserved < reserveBytes + UPLOAD_DISK_HEADROOM_BYTES) {
      throw new UploadAdmissionException(
        "insufficient_storage",
        HttpStatus.INSUFFICIENT_STORAGE,
        "UPLOAD_INSUFFICIENT_STORAGE",
        "Máy chủ không đủ dung lượng trống để nhận tệp này.",
      );
    }
    if (this.activeCount(ownerId) >= MAX_ACTIVE_UPLOADS_PER_ADMIN || this.activeCount() >= MAX_ACTIVE_UPLOADS_GLOBAL) {
      throw new UploadAdmissionException(
        "busy",
        HttpStatus.SERVICE_UNAVAILABLE,
        "UPLOAD_BUSY",
        "Đang có quá nhiều upload chạy cùng lúc. Vui lòng thử lại sau ít phút.",
        UPLOAD_RETRY_AFTER_SECONDS,
      );
    }
    this.reservations.set(key, {
      ownerId,
      remainingBytes: reserveBytes,
      lastActivityAt: this.now(),
      pinned,
    });
  }

  private isActive(reservation: Reservation | undefined) {
    return Boolean(reservation) && (reservation!.pinned || this.now() - reservation!.lastActivityAt <= UPLOAD_ACTIVE_WINDOW_MS);
  }

  /** Drops idle reservations so an abandoned upload stops holding a slot and disk space. */
  private prune() {
    for (const [key, reservation] of this.reservations) {
      if (!this.isActive(reservation)) {
        this.reservations.delete(key);
      }
    }
  }

  private recordRejection(request: UploadAdmissionRequest, error: UploadAdmissionException) {
    try {
      this.audit.record({
        actorId: request.ownerId,
        action: "upload.rejected",
        entityKind: "upload",
        metadata: { reason: error.reason, kind: request.kind, sizeBytes: request.sizeBytes },
      });
    } catch {
      // A failed audit write must not change the response the client receives.
    }
  }
}
