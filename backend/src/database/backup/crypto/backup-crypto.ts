import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { appendFile, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

export const BACKUP_PASSWORD_MIN_LENGTH = 8;
export const BACKUP_PASSWORD_MAX_LENGTH = 128;
export const MAX_ENCRYPTED_PAYLOAD_BYTES = 512 * 1024 * 1024;

const ENCRYPTED_BACKUP_MAGIC = Buffer.from("LUMIERE-EXPLORER-ENC2\0", "ascii");
const ENCRYPTED_BACKUP_VERSION = 2;
const ENCRYPTED_HEADER_MAX_BYTES = 4096;
const AUTH_TAG_BYTES = 16;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;
const SCRYPT_OPTIONS = {
  N: 16_384,
  r: 8,
  p: 1,
  maxmem: 32 * 1024 * 1024,
} as const;

export class BackupCryptoError extends Error {
  readonly code = "BACKUP_PASSWORD_INVALID";

  constructor(message = "Không thể giải mã tệp sao lưu.") {
    super(message);
    this.name = "BackupCryptoError";
  }
}

export type EncryptedBackupHeader = {
  version: typeof ENCRYPTED_BACKUP_VERSION;
  algorithm: "aes-256-gcm";
  kdf: "scrypt";
  salt: string;
  iv: string;
  plaintextBytes: number;
};

export function validateBackupPassword(password: string | undefined) {
  if (password === undefined || password.length === 0) {
    return;
  }
  if (password.length < BACKUP_PASSWORD_MIN_LENGTH || password.length > BACKUP_PASSWORD_MAX_LENGTH) {
    throw new BackupCryptoError(`Mật khẩu bản sao lưu phải dài từ ${BACKUP_PASSWORD_MIN_LENGTH} đến ${BACKUP_PASSWORD_MAX_LENGTH} ký tự.`);
  }
}

function deriveKey(password: string, salt: Buffer) {
  try {
    return scryptSync(password, salt, KEY_BYTES, SCRYPT_OPTIONS);
  } catch {
    throw new BackupCryptoError();
  }
}

function headerBytes(header: EncryptedBackupHeader) {
  return Buffer.from(JSON.stringify(header), "utf8");
}

function envelopePrefix(header: EncryptedBackupHeader) {
  const encodedHeader = headerBytes(header);
  if (encodedHeader.length > ENCRYPTED_HEADER_MAX_BYTES) {
    throw new BackupCryptoError();
  }
  const length = Buffer.alloc(4);
  length.writeUInt32BE(encodedHeader.length, 0);
  return { encodedHeader, prefix: Buffer.concat([ENCRYPTED_BACKUP_MAGIC, length, encodedHeader]) };
}

async function readExact(filePath: string, position: number, length: number) {
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(length);
    const result = await handle.read(buffer, 0, length, position);
    if (result.bytesRead !== length) {
      throw new BackupCryptoError();
    }
    return buffer;
  } finally {
    await handle.close();
  }
}

function parseHeader(encodedHeader: Buffer): EncryptedBackupHeader {
  try {
    const value = JSON.parse(encodedHeader.toString("utf8")) as Partial<EncryptedBackupHeader>;
    const plaintextBytes = value.plaintextBytes;
    if (value.version !== ENCRYPTED_BACKUP_VERSION
      || value.algorithm !== "aes-256-gcm"
      || value.kdf !== "scrypt"
      || typeof value.salt !== "string"
      || typeof value.iv !== "string"
      || typeof plaintextBytes !== "number"
      || !Number.isSafeInteger(plaintextBytes)
      || plaintextBytes < 1
      || plaintextBytes > MAX_ENCRYPTED_PAYLOAD_BYTES) {
      throw new Error("invalid header");
    }
    const salt = Buffer.from(value.salt, "base64");
    const iv = Buffer.from(value.iv, "base64");
    if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES) {
      throw new Error("invalid crypto parameters");
    }
    return value as EncryptedBackupHeader;
  } catch {
    throw new BackupCryptoError();
  }
}

export async function readEncryptedBackupHeader(filePath: string) {
  const fileStats = await stat(filePath);
  if (fileStats.size < ENCRYPTED_BACKUP_MAGIC.length + 4) {
    return null;
  }

  const magic = await readExact(filePath, 0, ENCRYPTED_BACKUP_MAGIC.length);
  if (!magic.equals(ENCRYPTED_BACKUP_MAGIC)) {
    return null;
  }

  const encodedLength = await readExact(filePath, ENCRYPTED_BACKUP_MAGIC.length, 4);
  const length = encodedLength.readUInt32BE(0);
  if (length < 2 || length > ENCRYPTED_HEADER_MAX_BYTES) {
    throw new BackupCryptoError();
  }
  const headerStart = ENCRYPTED_BACKUP_MAGIC.length + 4;
  const encodedHeader = await readExact(filePath, headerStart, length);
  const header = parseHeader(encodedHeader);
  const ciphertextStart = headerStart + length;
  if (fileStats.size <= ciphertextStart + AUTH_TAG_BYTES) {
    throw new BackupCryptoError();
  }
  if (fileStats.size - ciphertextStart - AUTH_TAG_BYTES !== header.plaintextBytes) {
    throw new BackupCryptoError();
  }
  return {
    header,
    encodedHeader,
    ciphertextStart,
    fileSize: fileStats.size,
  };
}

export async function isEncryptedBackupFile(filePath: string) {
  return Boolean(await readEncryptedBackupHeader(filePath));
}

export async function encryptBackupFile(inputPath: string, outputPath: string, password: string) {
  validateBackupPassword(password);
  const inputStats = await stat(inputPath);
  if (inputStats.size < 1 || inputStats.size > MAX_ENCRYPTED_PAYLOAD_BYTES) {
    throw new BackupCryptoError();
  }

  const header: EncryptedBackupHeader = {
    version: ENCRYPTED_BACKUP_VERSION,
    algorithm: "aes-256-gcm",
    kdf: "scrypt",
    salt: randomBytes(SALT_BYTES).toString("base64"),
    iv: randomBytes(IV_BYTES).toString("base64"),
    plaintextBytes: inputStats.size,
  };
  const { encodedHeader, prefix } = envelopePrefix(header);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(password, Buffer.from(header.salt, "base64")), Buffer.from(header.iv, "base64"));
  cipher.setAAD(encodedHeader);
  await writeFile(outputPath, prefix, { flag: "wx" });
  try {
    await pipeline(
      createReadStream(inputPath),
      cipher,
      createWriteStream(outputPath, { flags: "a" }),
    );
    await appendFile(outputPath, cipher.getAuthTag());
  } catch (error) {
    await rm(outputPath, { force: true }).catch(() => undefined);
    if (error instanceof BackupCryptoError) {
      throw error;
    }
    throw new BackupCryptoError();
  }
}

export async function decryptBackupFile(inputPath: string, outputPath: string, password: string) {
  validateBackupPassword(password);
  const metadata = await readEncryptedBackupHeader(inputPath);
  if (!metadata) {
    throw new BackupCryptoError();
  }

  const tag = await readExact(inputPath, metadata.fileSize - AUTH_TAG_BYTES, AUTH_TAG_BYTES);
  const decipher = createDecipheriv(
    "aes-256-gcm",
    deriveKey(password, Buffer.from(metadata.header.salt, "base64")),
    Buffer.from(metadata.header.iv, "base64"),
  );
  decipher.setAAD(metadata.encodedHeader);
  decipher.setAuthTag(tag);
  try {
    await pipeline(
      createReadStream(inputPath, { start: metadata.ciphertextStart, end: metadata.fileSize - AUTH_TAG_BYTES - 1 }),
      decipher,
      createWriteStream(outputPath, { flags: "wx" }),
    );
    const outputStats = await stat(outputPath);
    if (outputStats.size !== metadata.header.plaintextBytes) {
      throw new BackupCryptoError();
    }
  } catch (error) {
    await rm(outputPath, { force: true }).catch(() => undefined);
    if (error instanceof BackupCryptoError) {
      throw error;
    }
    throw new BackupCryptoError();
  }
}

export async function sha256File(filePath: string) {
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

export async function readEncryptedHeaderBytes(filePath: string) {
  const metadata = await readEncryptedBackupHeader(filePath);
  return metadata ? readFile(filePath).then((buffer) => buffer.subarray(0, metadata.ciphertextStart)) : null;
}
