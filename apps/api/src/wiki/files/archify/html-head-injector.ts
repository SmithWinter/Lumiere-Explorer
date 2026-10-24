import { createReadStream } from "node:fs";
import { Transform, type TransformCallback } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Response } from "express";

import type { FileEventLogger } from "../../../common/stored-file-response";
import { PRIVATE_NO_STORE } from "../../../common/stored-file-response";
import { EMBED_ZOOM_CONTROLS_STYLE } from "../../shared/wiki-records";

const HEAD_CLOSE_TAG = "</head>";
const EMBED_CONTROLS_MARKER = "data-lumiere-flow-player-controls";
const DEFAULT_MAX_SCAN_BYTES = 1024 * 1024;
// Enough bytes are held back between chunks to recognise a marker or tag that straddles a boundary.
const CARRY_BYTES = Math.max(HEAD_CLOSE_TAG.length, EMBED_CONTROLS_MARKER.length) - 1;

export type HtmlHeadInjectorOptions = {
  /** Markup inserted immediately before the first `</head>`. */
  markup?: string;
  /** Bytes inspected for `</head>` before the stream is passed through untouched. */
  maxScanBytes?: number;
};

/**
 * Inserts markup before the first `</head>` (case-insensitive) of an HTML byte stream without buffering the
 * whole document. The stream is passed through unchanged when the marker is already present or when no
 * `</head>` appears within the scan limit.
 */
export class HtmlHeadInjector extends Transform {
  private readonly markup: Buffer;
  private readonly maxScanBytes: number;
  private carry: Buffer = Buffer.alloc(0);
  private scannedBytes = 0;
  private passthrough = false;

  constructor(options: HtmlHeadInjectorOptions = {}) {
    super();
    this.markup = Buffer.from(options.markup ?? EMBED_ZOOM_CONTROLS_STYLE, "utf8");
    this.maxScanBytes = options.maxScanBytes ?? DEFAULT_MAX_SCAN_BYTES;
  }

  override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback) {
    if (this.passthrough) {
      callback(null, chunk);
      return;
    }

    const pending = Buffer.concat([this.carry, chunk]);
    // latin1 maps bytes 1:1 to characters, so indexes stay byte offsets and UTF-8 is never split.
    const text = pending.toString("latin1").toLowerCase();
    const markerIndex = text.indexOf(EMBED_CONTROLS_MARKER);
    const headIndex = text.indexOf(HEAD_CLOSE_TAG);

    if (markerIndex !== -1 && (headIndex === -1 || markerIndex < headIndex)) {
      this.passthrough = true;
      this.carry = Buffer.alloc(0);
      callback(null, pending);
      return;
    }

    if (headIndex !== -1) {
      this.passthrough = true;
      this.carry = Buffer.alloc(0);
      callback(null, Buffer.concat([pending.subarray(0, headIndex), this.markup, pending.subarray(headIndex)]));
      return;
    }

    this.scannedBytes += chunk.length;
    if (this.scannedBytes > this.maxScanBytes) {
      this.passthrough = true;
      this.carry = Buffer.alloc(0);
      callback(null, pending);
      return;
    }

    const keep = Math.min(CARRY_BYTES, pending.length);
    this.carry = pending.subarray(pending.length - keep);
    callback(null, pending.subarray(0, pending.length - keep));
  }

  override _flush(callback: TransformCallback) {
    const rest = this.carry;
    this.carry = Buffer.alloc(0);
    callback(null, rest);
  }
}

/** Streams an extracted Archify HTML entrypoint, optionally adding the embedded zoom controls. */
export async function sendFlowEntrypoint(
  res: Response,
  filePath: string,
  options: { showZoomControls: boolean },
  logger?: FileEventLogger,
) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("Cache-Control", PRIVATE_NO_STORE);
  res.setHeader("Content-Security-Policy", "sandbox allow-scripts");

  const source = createReadStream(filePath);
  try {
    if (options.showZoomControls) {
      await pipeline(source, new HtmlHeadInjector(), res);
    } else {
      await pipeline(source, res);
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ERR_STREAM_PREMATURE_CLOSE" && code !== "ECONNRESET") {
      logger?.logEvent(
        "file_stream_failed",
        { errorType: code ?? (error as Error).name, operation: "send_flow_entrypoint", status: res.headersSent ? res.statusCode : 500 },
        "HTTP",
        "error",
      );
    }
    if (res.headersSent) {
      res.destroy();
    } else {
      res.removeHeader("Content-Type");
      res.status(code === "ENOENT" ? 404 : 500).end();
    }
  }
}
