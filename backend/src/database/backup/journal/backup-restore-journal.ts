import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { wikiDataDirectory } from "../../../common/storage-path";
import { isRecord } from "../snapshot/backup-snapshot";

export const RESTORE_JOURNAL_VERSION = 1;
const RESTORE_JOURNAL_FILE_NAME = "restore-journal.json";

export type RestoreJournal = {
  version: typeof RESTORE_JOURNAL_VERSION;
  phase: "prepared" | "current-moved" | "filesystem-swapped" | "db-committing" | "db-committed";
  flowStorageDirectory: string;
  rollbackDirectory: string;
  importedDirectory: string;
  operationDirectory: string;
  snapshotPath: string;
  currentEntries: string[];
  importedEntries: string[];
  documentStorageDirectory?: string;
  documentRollbackDirectory?: string;
  importedDocumentDirectory?: string;
  documentCurrentEntries?: string[];
  documentImportedEntries?: string[];
};

export function restoreJournalPath() {
  return path.join(wikiDataDirectory(), ".backup-imports", RESTORE_JOURNAL_FILE_NAME);
}

export async function writeRestoreJournal(journal: RestoreJournal) {
  const journalPath = restoreJournalPath();
  await mkdir(path.dirname(journalPath), { recursive: true });
  const temporaryPath = `${journalPath}.${randomUUID()}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(journal, null, 2), { flag: "wx" });
  await rename(temporaryPath, journalPath);
}

export async function finishRestoreJournal(journal: RestoreJournal) {
  await rm(journal.operationDirectory, { recursive: true, force: true }).catch(() => undefined);
}

export async function rollbackRestoreJournal(journal: RestoreJournal) {
  const shouldRemoveImported = journal.phase === "current-moved"
    || journal.phase === "filesystem-swapped"
    || journal.phase === "db-committing";
  if (shouldRemoveImported) {
    for (const entry of journal.importedEntries) {
      await rm(path.join(journal.flowStorageDirectory, entry), { recursive: true, force: true }).catch(() => undefined);
    }
  }

  await mkdir(journal.flowStorageDirectory, { recursive: true });
  for (const entry of journal.currentEntries) {
    const source = path.join(journal.rollbackDirectory, entry);
    const destination = path.join(journal.flowStorageDirectory, entry);
    const sourceExists = await pathExists(source);
    const destinationExists = await pathExists(destination);
    if (sourceExists && !destinationExists) {
      await renameEntry(source, destination);
    } else if (sourceExists && destinationExists) {
      await rm(source, { recursive: true, force: true });
    }
  }
  if (journal.documentStorageDirectory && journal.documentRollbackDirectory) {
    const documentImportedEntries = journal.documentImportedEntries ?? [];
    if (shouldRemoveImported) {
      for (const entry of documentImportedEntries) {
        await rm(path.join(journal.documentStorageDirectory, entry), { recursive: true, force: true }).catch(() => undefined);
      }
    }
    await mkdir(journal.documentStorageDirectory, { recursive: true });
    for (const entry of journal.documentCurrentEntries ?? []) {
      const source = path.join(journal.documentRollbackDirectory, entry);
      const destination = path.join(journal.documentStorageDirectory, entry);
      const sourceExists = await pathExists(source);
      const destinationExists = await pathExists(destination);
      if (sourceExists && !destinationExists) {
        await renameEntry(source, destination);
      } else if (sourceExists && destinationExists) {
        await rm(source, { recursive: true, force: true });
      }
    }
  }
  await finishRestoreJournal(journal);
}

export function isRestoreJournal(value: unknown): value is RestoreJournal {
  return isRecord(value)
    && value.version === RESTORE_JOURNAL_VERSION
    && typeof value.phase === "string"
    && ["prepared", "current-moved", "filesystem-swapped", "db-committing", "db-committed"].includes(value.phase)
    && typeof value.flowStorageDirectory === "string"
    && typeof value.rollbackDirectory === "string"
    && typeof value.importedDirectory === "string"
    && typeof value.operationDirectory === "string"
    && typeof value.snapshotPath === "string"
    && Array.isArray(value.currentEntries)
    && value.currentEntries.every((entry) => typeof entry === "string")
    && Array.isArray(value.importedEntries)
    && value.importedEntries.every((entry) => typeof entry === "string");
}

export async function renameEntry(source: string, destination: string) {
  const parent = path.dirname(destination);
  await mkdir(parent, { recursive: true });
  await rename(source, destination);
}

async function pathExists(value: string) {
  try {
    await stat(value);
    return true;
  } catch {
    return false;
  }
}
