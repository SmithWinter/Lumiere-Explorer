import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  BackupCryptoError,
  decryptBackupFile,
  encryptBackupFile,
  isEncryptedBackupFile,
} from "./backup-crypto";

test("encrypted backup round-trips with the correct password", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "lumiere-backup-crypto-test-"));
  const sourcePath = path.join(directory, "source.tar.gz");
  const encryptedPath = path.join(directory, "source.tar.gz.enc");
  const decryptedPath = path.join(directory, "decrypted.tar.gz");
  const source = Buffer.from("workspace backup payload", "utf8");

  try {
    await writeFile(sourcePath, source, { flag: "wx" });
    await encryptBackupFile(sourcePath, encryptedPath, "test-password");
    assert.equal(await isEncryptedBackupFile(encryptedPath), true);
    await decryptBackupFile(encryptedPath, decryptedPath, "test-password");
    assert.deepEqual(await readFile(decryptedPath), source);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("wrong password and tampering are rejected", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "lumiere-backup-crypto-test-"));
  const sourcePath = path.join(directory, "source.tar.gz");
  const encryptedPath = path.join(directory, "source.tar.gz.enc");
  const wrongPasswordPath = path.join(directory, "wrong.tar.gz");
  const tamperedPath = path.join(directory, "tampered.tar.gz.enc");
  const source = Buffer.from("workspace backup payload", "utf8");

  try {
    await writeFile(sourcePath, source, { flag: "wx" });
    await encryptBackupFile(sourcePath, encryptedPath, "test-password");

    await assert.rejects(
      decryptBackupFile(encryptedPath, wrongPasswordPath, "wrong-pass"),
      BackupCryptoError,
    );

    const encrypted = await readFile(encryptedPath);
    encrypted[encrypted.length - 1] ^= 0xff;
    await writeFile(tamperedPath, encrypted, { flag: "wx" });
    await assert.rejects(
      decryptBackupFile(tamperedPath, path.join(directory, "tampered.tar.gz"), "test-password"),
      BackupCryptoError,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
