import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { AuditService } from "./audit.service";
import { DatabaseService } from "../database/database.service";

test("audit events keep actor attribution and strip sensitive metadata", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-audit-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES ('audit-user', 'audit@example.test', 'admin', 1, ?, '')
    `).run(now);
    const audit = new AuditService(database);
    audit.record({
      actorId: "audit-user",
      action: "flow.created",
      entityKind: "flow",
      entityId: "flow-1",
      metadata: {
        title: "Runbook",
        sizeBytes: 42,
        content: "private body",
        token: "secret",
        nested: { hidden: true },
      },
    });

    const result = audit.list({ page: 1, limit: 10, entityKind: "flow", entityId: "flow-1" });
    assert.equal(result.total, 1);
    assert.equal(result.items[0]?.actor.email, "audit@example.test");
    assert.deepEqual(result.items[0]?.metadata, { title: "Runbook", sizeBytes: 42 });

    audit.record({
      actorId: "audit-user",
      action: "document.created",
      entityKind: "document",
      entityId: "document-1",
      metadata: { documentType: "pdf" },
    });
    const uploadResult = audit.list({ page: 1, limit: 10, action: "upload" });
    assert.equal(uploadResult.total, 2);
    assert.deepEqual(new Set(uploadResult.items.map((item) => item.action)), new Set(["flow.created", "document.created"]));

    const firstAuditPage = audit.list({ page: 1, limit: 1 });
    const secondAuditPage = audit.list({ page: 2, limit: 1 });
    assert.equal(firstAuditPage.total, 2);
    assert.equal(secondAuditPage.total, 2);
    assert.equal(firstAuditPage.items.length, 1);
    assert.equal(secondAuditPage.items.length, 1);
    assert.notEqual(firstAuditPage.items[0]?.id, secondAuditPage.items[0]?.id);

    assert.throws(() => audit.record({
      actorId: "audit-user",
      action: "unknown.event" as never,
      entityKind: "flow",
    }), /not allowlisted/);
  } finally {
    database.onModuleDestroy();
    if (previousDataDirectory === undefined) {
      delete process.env.WIKIEXPLORER_DATA_DIR;
    } else {
      process.env.WIKIEXPLORER_DATA_DIR = previousDataDirectory;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

test("audit allowlists profile changes and keeps the user actor visible to admins", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-audit-profile-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    const now = new Date().toISOString();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES ('member-actor', 'member@example.test', 'member', 1, ?, '')
    `).run(now);
    const audit = new AuditService(database);
    audit.record({
      actorId: "member-actor",
      action: "user.profile_updated",
      entityKind: "user",
      entityId: "member-actor",
      metadata: { displayNameChanged: true, avatarChanged: false },
    });

    const result = audit.list({ page: 1, limit: 10, entityKind: "user", entityId: "member-actor" });
    assert.equal(result.total, 1);
    assert.equal(result.items[0]?.actor.email, "member@example.test");
    assert.deepEqual(result.items[0]?.metadata, { displayNameChanged: true, avatarChanged: false });
  } finally {
    database.onModuleDestroy();
    if (previousDataDirectory === undefined) {
      delete process.env.WIKIEXPLORER_DATA_DIR;
    } else {
      process.env.WIKIEXPLORER_DATA_DIR = previousDataDirectory;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

test("audit keeps six months of events and deletes older ones", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lumiere-audit-retention-"));
  const previousDataDirectory = process.env.WIKIEXPLORER_DATA_DIR;
  process.env.WIKIEXPLORER_DATA_DIR = directory;
  const database = new DatabaseService();
  try {
    database.onModuleInit();
    database.db.prepare(`
      INSERT INTO users (id, email, role, is_active, created_at, last_login_at)
      VALUES ('audit-user', 'audit@example.test', 'admin', 1, ?, '')
    `).run(new Date().toISOString());
    const audit = new AuditService(database);
    for (const entityId of ["old", "recent"]) {
      audit.record({ actorId: "audit-user", action: "flow.created", entityKind: "flow", entityId });
    }
    const now = new Date("2026-10-24T00:00:00.000Z");
    database.db.prepare("UPDATE audit_events SET created_at = ? WHERE entity_id = 'old'").run("2026-04-01T00:00:00.000Z");
    database.db.prepare("UPDATE audit_events SET created_at = ? WHERE entity_id = 'recent'").run("2026-05-01T00:00:00.000Z");

    assert.equal(audit.pruneExpired(now), 1);
    const remaining = database.db.prepare("SELECT entity_id AS entityId FROM audit_events").all() as Array<{ entityId: string }>;
    assert.deepEqual(remaining.map((row) => row.entityId), ["recent"]);
  } finally {
    database.onModuleDestroy();
    if (previousDataDirectory === undefined) {
      delete process.env.WIKIEXPLORER_DATA_DIR;
    } else {
      process.env.WIKIEXPLORER_DATA_DIR = previousDataDirectory;
    }
    await rm(directory, { recursive: true, force: true });
  }
});
