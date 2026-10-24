import assert from "node:assert/strict";
import { test } from "node:test";

import {
  formatWorkspaceBackupContentDisposition,
  formatWorkspaceBackupFileName,
  normalizeWorkspaceBackupName,
} from "./backup-file-name";

test("workspace backup filenames use the lumiere-explorer day-month-year pattern", () => {
  const date = new Date("2026-10-11T12:34:56.000Z");

  assert.equal(formatWorkspaceBackupFileName(date), "lumiere-explorer-11-10-2026.tar.gz");
  assert.equal(formatWorkspaceBackupFileName(date, true), "lumiere-explorer-11-10-2026.tar.gz.enc");
});

test("workspace backup filenames preserve a safe custom name and append the managed extension", () => {
  const date = new Date("2026-10-11T12:34:56.000Z");

  assert.equal(normalizeWorkspaceBackupName("  Nội dung quý 4.tar.gz  "), "Nội dung quý 4");
  assert.equal(formatWorkspaceBackupFileName(date, false, "Nội dung quý 4.tar.gz"), "Nội dung quý 4.tar.gz");
  assert.equal(formatWorkspaceBackupFileName(date, true, "Nội dung quý 4.tar.gz"), "Nội dung quý 4.tar.gz.enc");
});

test("workspace backup custom names cannot inject paths or control characters", () => {
  assert.equal(normalizeWorkspaceBackupName("../bản\n\sao\\lưu"), "..-bản-sao-lưu");
  assert.equal(normalizeWorkspaceBackupName(".tar.gz"), undefined);
});

test("workspace backup content disposition includes a safe fallback and UTF-8 filename", () => {
  const header = formatWorkspaceBackupContentDisposition("Bản sao lưu tháng 10.tar.gz");

  assert.match(header, /^attachment; filename="Ban sao luu thang 10\.tar\.gz";/);
  assert.match(header, /filename\*=UTF-8''B%E1%BA%A3n%20sao%20l%C6%B0u%20th%C3%A1ng%2010\.tar\.gz$/);
});
