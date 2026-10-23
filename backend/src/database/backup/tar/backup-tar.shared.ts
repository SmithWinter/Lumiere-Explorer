import { open } from "node:fs/promises";

export const MAX_BACKUP_ENTRIES = 100_000;

export const MAX_BACKUP_UNCOMPRESSED_BYTES = 2 * 1024 * 1024 * 1024;

export const MAX_MANIFEST_BYTES = 4 * 1024 * 1024;

export type TarLimits = {
  maxEntries: number;
  maxUncompressedBytes: number;
  maxManifestBytes: number;
};

export const DEFAULT_TAR_LIMITS: TarLimits = {
  maxEntries: MAX_BACKUP_ENTRIES,
  maxUncompressedBytes: MAX_BACKUP_UNCOMPRESSED_BYTES,
  maxManifestBytes: MAX_MANIFEST_BYTES,
};

export type BackupSource =
  | { archivePath: string; buffer: Buffer; sizeBytes: number }
  | { archivePath: string; sourcePath: string; sizeBytes: number };

export type TarReadState = {
  kind: "file" | "longpath";
  name: string;
  remaining: number;
  padding: number;
  chunks: Buffer[];
  handle?: Awaited<ReturnType<typeof open>>;
};
