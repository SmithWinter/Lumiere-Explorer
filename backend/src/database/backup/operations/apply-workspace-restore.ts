import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { wikiDataDirectory } from "../../../common/storage-path";
import type { WorkspaceBackupSnapshot } from "../shared/backup-types";
import {
  copyWorkspaceDirectory,
  copyWorkspaceFile,
  resolvePayloadFile,
  validateDocumentStorageKey,
  validateStorageKey,
} from "../payload/backup-payload-files";
import {
  finishRestoreJournal,
  renameEntry,
  RESTORE_JOURNAL_VERSION,
  restoreJournalPath,
  rollbackRestoreJournal,
  writeRestoreJournal,
  type RestoreJournal,
} from "../journal/backup-restore-journal";
import type { BackupService } from "../backup.service";

export async function applyWorkspaceRestore(
this: BackupService,
  snapshot: WorkspaceBackupSnapshot,
  attributionUserId: string,
  payloadDirectory: string,
) {
  const backupDirectory = path.join(wikiDataDirectory(), ".backup-imports");
  const operationDirectory = await mkdtemp(path.join(backupDirectory, "restore-operation-"));
  const importedDirectory = path.join(operationDirectory, "imported");
  const rollbackDirectory = path.join(operationDirectory, "rollback");
  const documentRollbackDirectory = path.join(operationDirectory, "rollback-documents");
  const snapshotPath = path.join(operationDirectory, "workspace.json");
  const flowStorageDirectory = path.join(wikiDataDirectory(), "flows");
  const documentStorageDirectory = path.join(wikiDataDirectory(), "documents");
  const journalPath = restoreJournalPath();
  const importedFlowDirectory = path.join(importedDirectory, "flows");
  const importedDocumentDirectory = path.join(importedDirectory, "documents");
  await mkdir(importedFlowDirectory, { recursive: true });
  await mkdir(importedDocumentDirectory, { recursive: true });
  await writeFile(snapshotPath, JSON.stringify(snapshot), { flag: "wx" });

  for (const flow of snapshot.flows) {
    const storageKey = validateStorageKey(flow.storageKey);
    await copyWorkspaceFile(
      resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", storageKey)),
      path.join(importedFlowDirectory, storageKey),
      path.posix.join("storage", "flows", storageKey),
      flow.sizeBytes,
    );
    if (flow.extractionStatus === "ready") {
      await copyWorkspaceDirectory(
        resolvePayloadFile(payloadDirectory, path.posix.join("storage", "flows", flow.id)),
        path.join(importedFlowDirectory, flow.id),
        path.posix.join("storage", "flows", flow.id),
      );
    }
  }
  for (const document of snapshot.documents) {
    const storageKey = validateDocumentStorageKey(document.storageKey, document.documentType);
    await copyWorkspaceFile(
      resolvePayloadFile(payloadDirectory, path.posix.join("storage", "documents", storageKey)),
      path.join(importedDocumentDirectory, storageKey),
      path.posix.join("storage", "documents", storageKey),
      document.sizeBytes,
    );
  }
  for (const version of snapshot.versions ?? []) {
    const storageName = version.entityKind === "flow" ? "flows" : "documents";
    const storageDirectory = version.entityKind === "flow" ? importedFlowDirectory : importedDocumentDirectory;
    const fileName = path.basename(this.versionService.payloadPath(version));
    await copyWorkspaceFile(
      resolvePayloadFile(payloadDirectory, path.posix.join("storage", storageName, ".versions", version.id, fileName)),
      path.join(storageDirectory, ".versions", version.id, fileName),
      path.posix.join("storage", storageName, ".versions", version.id, fileName),
      version.sizeBytes,
    );
  }

  await mkdir(flowStorageDirectory, { recursive: true });
  const currentEntries = (await readdir(flowStorageDirectory, { withFileTypes: true }))
    .filter((entry) => entry.name !== ".revisions"
      && (entry.name !== ".versions" || snapshot.versions !== undefined))
    .map((entry) => entry.name)
    .sort();
  const importedEntries = (await readdir(importedFlowDirectory, { withFileTypes: true }))
    .map((entry) => entry.name)
    .sort();
  await mkdir(documentStorageDirectory, { recursive: true });
  const documentCurrentEntries = (await readdir(documentStorageDirectory, { withFileTypes: true }))
    .filter((entry) => entry.name !== ".versions" || snapshot.versions !== undefined)
    .map((entry) => entry.name)
    .sort();
  const documentImportedEntries = (await readdir(importedDocumentDirectory, { withFileTypes: true }))
    .map((entry) => entry.name)
    .sort();
  let journal: RestoreJournal = {
    version: RESTORE_JOURNAL_VERSION,
    phase: "prepared",
    flowStorageDirectory,
    rollbackDirectory,
    importedDirectory: importedFlowDirectory,
    operationDirectory,
    snapshotPath,
    currentEntries,
    importedEntries,
    documentStorageDirectory,
    documentRollbackDirectory,
    importedDocumentDirectory,
    documentCurrentEntries,
    documentImportedEntries,
  };
  await writeRestoreJournal(journal);

  try {
    for (const entry of currentEntries) {
      await renameEntry(path.join(flowStorageDirectory, entry), path.join(rollbackDirectory, entry));
    }
    for (const entry of documentCurrentEntries) {
      await renameEntry(path.join(documentStorageDirectory, entry), path.join(documentRollbackDirectory, entry));
    }
    journal = { ...journal, phase: "current-moved" };
    await writeRestoreJournal(journal);

    for (const entry of importedEntries) {
      await renameEntry(path.join(importedFlowDirectory, entry), path.join(flowStorageDirectory, entry));
    }
    for (const entry of documentImportedEntries) {
      await renameEntry(path.join(importedDocumentDirectory, entry), path.join(documentStorageDirectory, entry));
    }
    journal = { ...journal, phase: "filesystem-swapped" };
    await writeRestoreJournal(journal);
    journal = { ...journal, phase: "db-committing" };
    await writeRestoreJournal(journal);
    const summary = this.database.replaceWorkspace(snapshot, attributionUserId);
    journal = { ...journal, phase: "db-committed" };
    await writeRestoreJournal(journal);
    await finishRestoreJournal(journal);
    await rm(journalPath, { force: true });
    return summary;
  } catch (error) {
    if (journal.phase === "db-committing" && this.database.workspaceMatchesSnapshot(snapshot)) {
      journal = { ...journal, phase: "db-committed" };
      await writeRestoreJournal(journal).catch(() => undefined);
      await finishRestoreJournal(journal);
      await rm(journalPath, { force: true }).catch(() => undefined);
      return {
        users: (this.database.db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }).count,
        categories: snapshot.categories.length,
        flows: snapshot.flows.length,
        documents: snapshot.documents.length,
      };
    }
    await rollbackRestoreJournal(journal).catch(() => undefined);
    await rm(journalPath, { force: true }).catch(() => undefined);
    throw error;
  }
}
