import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BackupContractException } from "../shared/backup-errors";
import {
  isWorkspaceBackupManifest,
  parseWorkspaceSnapshot,
  pathsHasPrefix,
  stableSnapshot,
  WORKSPACE_BACKUP_FORMAT,
  WORKSPACE_BACKUP_VERSION,
} from "./backup-snapshot";

function folder(id: string, parentId: string | null = null, slug = id) {
  return { id, label: `Folder ${id}`, parentId, slug, createdAt: "2026-01-01T00:00:00.000Z" };
}

function archify(id: string, categoryId: string | null = null) {
  return {
    id,
    title: `Archify ${id}`,
    categoryId,
    originalFileName: `${id}.archify`,
    storageKey: `${id}.archify`,
    sizeBytes: 10,
    fileNames: ["index.html"],
    extractionStatus: "ready",
    extractedBytes: 20,
    entrypointFile: "index.html",
    extractedAt: "2026-01-01T00:00:00.000Z",
    uploadedAt: "2026-01-01T00:00:00.000Z",
  };
}

function markdown(id: string, categoryId: string | null = null) {
  return {
    id,
    title: `Doc ${id}`,
    categoryId,
    originalFileName: `${id}.md`,
    storageKey: `${id}.md`,
    documentType: "markdown",
    mimeType: "text/markdown; charset=utf-8",
    sizeBytes: 5,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function manifest(overrides: Record<string, unknown> = {}) {
  return {
    format: WORKSPACE_BACKUP_FORMAT,
    version: WORKSPACE_BACKUP_VERSION,
    createdAt: "2026-01-01T00:00:00.000Z",
    encrypted: false,
    workspaceFile: "workspace.json",
    counts: { categories: 1, flows: 0, documents: 0 },
    files: [{ path: "workspace.json", sizeBytes: 12, sha256: "abc" }],
    ...overrides,
  };
}

function invalidSnapshot(value: unknown, message?: RegExp) {
  assert.throws(
    () => parseWorkspaceSnapshot(value),
    (error: unknown) => {
      assert.ok(error instanceof BackupContractException);
      assert.equal(error.code, "BACKUP_PREVIEW_INVALID");
      if (message) {
        assert.match(String(error.message), message);
      }
      return true;
    },
  );
}

describe("workspace backup manifest", () => {
  it("accepts a well-formed manifest and tolerates the legacy optional fields", () => {
    assert.equal(isWorkspaceBackupManifest(manifest()), true);
    assert.equal(isWorkspaceBackupManifest(manifest({ rootSelected: true })), true);
    assert.equal(isWorkspaceBackupManifest(manifest({ counts: { categories: 1, flows: 0 } })), true);
  });

  it("rejects a wrong format or version", () => {
    assert.equal(isWorkspaceBackupManifest(manifest({ format: "other-backup" })), false);
    assert.equal(isWorkspaceBackupManifest(manifest({ version: WORKSPACE_BACKUP_VERSION + 1 })), false);
    assert.equal(isWorkspaceBackupManifest(manifest({ workspaceFile: "../workspace.json" })), false);
  });

  it("rejects malformed counts and file entries", () => {
    assert.equal(isWorkspaceBackupManifest(manifest({ counts: { categories: "1", flows: 0 } })), false);
    assert.equal(isWorkspaceBackupManifest(manifest({ files: [{ path: "a", sizeBytes: -1, sha256: "x" }] })), false);
    assert.equal(isWorkspaceBackupManifest(manifest({ files: [{ path: "a", sizeBytes: 1 }] })), false);
    assert.equal(isWorkspaceBackupManifest(null), false);
    assert.equal(isWorkspaceBackupManifest([]), false);
  });
});

describe("workspace snapshot validation", () => {
  it("parses a consistent folder tree with files in it", () => {
    const snapshot = parseWorkspaceSnapshot({
      categories: [folder("root"), folder("child", "root")],
      flows: [archify("flow-1", "child")],
      documents: [markdown("doc-1", "root"), markdown("doc-2")],
    });
    assert.equal(snapshot.categories.length, 2);
    assert.equal(snapshot.flows[0].categoryId, "child");
    assert.equal(snapshot.documents[1].categoryId, null);
    assert.equal(snapshot.categories[0].trashedAt, null);
  });

  it("rejects an orphaned folder whose parent is missing", () => {
    invalidSnapshot({ categories: [folder("child", "ghost")], flows: [] }, /Folder cha không tồn tại/);
  });

  it("rejects a folder tree that contains a cycle", () => {
    invalidSnapshot(
      { categories: [folder("a", "b"), folder("b", "a")], flows: [] },
      /vòng lặp/,
    );
  });

  it("rejects duplicate or empty ids and duplicate slugs", () => {
    invalidSnapshot({ categories: [folder("a"), folder("a", null, "other")], flows: [] }, /ID trùng lặp/);
    invalidSnapshot({ categories: [folder(" ")], flows: [] }, /ID trùng lặp hoặc rỗng/);
    invalidSnapshot({ categories: [folder("a", null, "same"), folder("b", null, "same")], flows: [] }, /slug Folder trùng/);
  });

  it("rejects files that point at a folder outside the snapshot", () => {
    invalidSnapshot({ categories: [folder("a")], flows: [archify("f", "ghost")] }, /File Archify đang trỏ tới Folder không tồn tại/);
    invalidSnapshot({ categories: [folder("a")], flows: [], documents: [markdown("d", "ghost")] }, /File đang trỏ tới Folder không tồn tại/);
  });

  it("rejects account data and unexpected author fields", () => {
    for (const forbidden of ["users", "sessions", "otpChallenges", "otp_challenges"]) {
      invalidSnapshot({ categories: [], flows: [], [forbidden]: [] }, /không chứa workspace snapshot hợp lệ/);
    }
    invalidSnapshot({ categories: [{ ...folder("a"), createdBy: "someone" }], flows: [] }, /Folder không hợp lệ/);
  });

  it("rejects a document whose MIME type does not match its extension", () => {
    invalidSnapshot(
      { categories: [], flows: [], documents: [{ ...markdown("d"), mimeType: "application/pdf" }] },
      /MIME File không khớp/,
    );
  });

  it("orders the stable snapshot by id so reordering rows does not change it", () => {
    const left = parseWorkspaceSnapshot({ categories: [folder("b"), folder("a")], flows: [] });
    const right = parseWorkspaceSnapshot({ categories: [folder("a"), folder("b")], flows: [] });
    assert.equal(stableSnapshot(left), stableSnapshot(right));
    const changed = parseWorkspaceSnapshot({ categories: [folder("a"), { ...folder("b"), label: "Renamed" }], flows: [] });
    assert.notEqual(stableSnapshot(left), stableSnapshot(changed));
  });

  it("matches archive paths by prefix", () => {
    const paths = new Set(["manifest.json", "storage/flows/flow-1/index.html"]);
    assert.equal(pathsHasPrefix(paths, "storage/flows/flow-1/"), true);
    assert.equal(pathsHasPrefix(paths, "storage/flows/flow-2/"), false);
  });
});
