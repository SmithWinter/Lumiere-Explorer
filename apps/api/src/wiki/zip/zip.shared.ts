import { type FileHandle } from "node:fs/promises";
import { crc32 } from "node:zlib";

export const MAX_ARCHIVE_ENTRIES = 5_000;
export const MAX_EXTRACTED_BYTES = 200 * 1024 * 1024;
export const MAX_CENTRAL_DIRECTORY_BYTES = 32 * 1024 * 1024;
export const MAX_CANDIDATE_BYTES = 5 * 1024 * 1024;
export const MAX_PREVIEW_HTML_BYTES = 5 * 1024 * 1024;
export const ARCHIFY_HTML_SNIFF_BYTES = 256 * 1024;
export const END_OF_CENTRAL_DIRECTORY_SEARCH_BYTES = 65_557;
export const ENTRY_READ_CHUNK_BYTES = 1024 * 1024;

export type ZipEntry = {
  name: string;
  flags: number;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  crc32: number;
  localHeaderOffset: number;
  externalAttributes: number;
};

export type ZipArchiveInspection = {
  entries: ZipEntry[];
  fileNames: string[];
  uncompressedBytes: number;
  entrypointFile: string | null;
};

export type ZipExtractionResult = {
  fileNames: string[];
  extractedBytes: number;
  entrypointFile: string | null;
  archify: ArchifyValidation;
};

export type ZipPreviewResult = ZipExtractionResult & {
  previewHtml: string | null;
};

export type ArchifyValidation = {
  candidateFile: string;
  htmlFile: string;
  title: string;
  schemaVersion: number;
};

export type OpenArchive = {
  path: string;
  handle: FileHandle;
  size: number;
};

export type CapturedPayload = { name: string; payload: Buffer };

export class EntrySizeMismatchError extends Error {}
