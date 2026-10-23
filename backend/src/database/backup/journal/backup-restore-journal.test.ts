import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import {
  isRestoreJournal,
  RESTORE_JOURNAL_VERSION,
  restoreJournalPath,
  rollbackRestoreJournal,
  writeRestoreJournal,
  type RestoreJournal,
} from "./backup-restore-journal";

async function exists(target: string) {
  return stat(target).then(() => true, () => false);
}

describe("restore journal", () => {
  let dataDirectory: string;
  let previousDataDirectory: string | undefined;

  beforeEach(async () => {
    dataDirectory = await mkdtemp(path.join(os.tmpdir(), "restore-journal-test-"));
    previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
    process.env.WIKIEXPLORER_DATA_DIR = dataDirectory;
  });

  afterEach(async () => {
    if (previousDataDirectory === undefined) {
      delete process.env.WIKIEXPLORER_DATA_DIR;
    } else {
      process.env.WIKIEXPLORER_DATA_DIR = previousDataDirectory;
    }
    await rm(dataDirectory, { recursive: true, force: true });
  });

  function journalFor(phase: RestoreJournal["phase"]): RestoreJournal {
    const operationDirectory = path.join(dataDirectory, ".backup-imports", "restore-1");
    return {
      version: RESTORE_JOURNAL_VERSION,
      phase,
      flowStorageDirectory: path.join(dataDirectory, "flows"),
      rollbackDirectory: path.join(operationDirectory, "rollback"),
      importedDirectory: path.join(operationDirectory, "imported"),
      operationDirectory,
      snapshotPath: path.join(operationDirectory, "snapshot.json"),
      currentEntries: ["old-flow"],
      importedEntries: ["new-flow"],
      documentStorageDirectory: path.join(dataDirectory, "documents"),
      documentRollbackDirectory: path.join(operationDirectory, "document-rollback"),
      importedDocumentDirectory: path.join(operationDirectory, "document-imported"),
      documentCurrentEntries: ["old.md"],
      documentImportedEntries: ["new.md"],
    };
  }

  it("recognises a valid journal and rejects unknown phases or missing fields", () => {
    const journal = journalFor("prepared");
    assert.equal(isRestoreJournal(journal), true);
    assert.equal(isRestoreJournal({ ...journal, phase: "finished" }), false);
    assert.equal(isRestoreJournal({ ...journal, version: 99 }), false);
    assert.equal(isRestoreJournal({ ...journal, currentEntries: [1] }), false);
    assert.equal(isRestoreJournal(null), false);
  });

  it("writes the journal atomically under the import directory", async () => {
    const journal = journalFor("prepared");
    await writeRestoreJournal(journal);
    assert.equal(restoreJournalPath(), path.join(dataDirectory, ".backup-imports", "restore-journal.json"));
    assert.deepEqual(JSON.parse(await readFile(restoreJournalPath(), "utf8")), journal);
    await writeRestoreJournal({ ...journal, phase: "current-moved" });
    assert.equal(JSON.parse(await readFile(restoreJournalPath(), "utf8")).phase, "current-moved");
  });

  it("rolls back a swapped restore: imported entries go away and the previous ones return", async () => {
    const journal = journalFor("filesystem-swapped");
    await mkdir(journal.flowStorageDirectory, { recursive: true });
    await mkdir(path.join(journal.flowStorageDirectory, "new-flow"));
    await mkdir(path.join(journal.rollbackDirectory, "old-flow"), { recursive: true });
    await writeFile(path.join(journal.rollbackDirectory, "old-flow", "index.html"), "previous flow");
    await mkdir(journal.documentStorageDirectory!, { recursive: true });
    await writeFile(path.join(journal.documentStorageDirectory!, "new.md"), "imported document");
    await mkdir(journal.documentRollbackDirectory!, { recursive: true });
    await writeFile(path.join(journal.documentRollbackDirectory!, "old.md"), "previous document");

    await rollbackRestoreJournal(journal);

    assert.equal(await exists(path.join(journal.flowStorageDirectory, "new-flow")), false);
    assert.equal(await readFile(path.join(journal.flowStorageDirectory, "old-flow", "index.html"), "utf8"), "previous flow");
    assert.equal(await exists(path.join(journal.documentStorageDirectory!, "new.md")), false);
    assert.equal(await readFile(path.join(journal.documentStorageDirectory!, "old.md"), "utf8"), "previous document");
    assert.equal(await exists(journal.operationDirectory), false);
  });

  it("keeps imported entries when rolling back a journal that never moved the current data", async () => {
    const journal = journalFor("prepared");
    await mkdir(path.join(journal.flowStorageDirectory, "old-flow"), { recursive: true });
    await mkdir(path.join(journal.flowStorageDirectory, "new-flow"), { recursive: true });
    await mkdir(journal.operationDirectory, { recursive: true });

    await rollbackRestoreJournal(journal);

    assert.equal(await exists(path.join(journal.flowStorageDirectory, "old-flow")), true);
    assert.equal(await exists(path.join(journal.flowStorageDirectory, "new-flow")), true);
    assert.equal(await exists(journal.operationDirectory), false);
  });
});
