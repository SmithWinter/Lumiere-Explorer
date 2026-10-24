import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import type { AuthUser } from "../common/types";
import { DatabaseService } from "../database/database.service";

export type AuditEntityKind = "category" | "flow" | "document" | "user" | "backup" | "workspace" | "version" | "upload";
export type AuditAction =
  | "category.created"
  | "category.updated"
  | "category.deleted"
  | "category.trashed"
  | "flow.created"
  | "flow.replaced"
  | "flow.updated"
  | "flow.deleted"
  | "flow.trashed"
  | "flow.purged"
  | "flow.extracted"
  | "flow.version_restored"
  | "document.created"
  | "document.replaced"
  | "document.updated"
  | "document.deleted"
  | "document.trashed"
  | "document.purged"
  | "document.version_restored"
  | "items.moved"
  | "items.copied"
  | "backup.exported"
  | "backup.prepared"
  | "backup.restored"
  | "trash.restored"
  | "trash.emptied"
  | "user.created"
  | "user.role_changed"
  | "user.access_granted"
  | "user.access_revoked"
  | "user.deleted"
  | "user.profile_updated"
  | "upload.rejected";

export type AuditRecordInput = {
  actorId: string;
  action: AuditAction;
  entityKind: AuditEntityKind;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
};

export type AuditListInput = {
  page: number;
  limit: number;
  action?: string;
  entityKind?: AuditEntityKind;
  entityId?: string;
  actorId?: string;
  from?: string;
  to?: string;
};

const MAX_METADATA_BYTES = 4_096;
const SAFE_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,48}$/;
const AUDIT_ACTIONS: ReadonlySet<string> = new Set([
  "category.created",
  "category.updated",
  "category.deleted",
  "category.trashed",
  "flow.created",
  "flow.replaced",
  "flow.updated",
  "flow.deleted",
  "flow.trashed",
  "flow.purged",
  "flow.extracted",
  "flow.version_restored",
  "document.created",
  "document.replaced",
  "document.updated",
  "document.deleted",
  "document.trashed",
  "document.purged",
  "document.version_restored",
  "items.moved",
  "items.copied",
  "backup.exported",
  "backup.prepared",
  "backup.restored",
  "trash.restored",
  "trash.emptied",
  "user.created",
  "user.role_changed",
  "user.access_granted",
  "user.access_revoked",
  "user.deleted",
  "user.profile_updated",
  "upload.rejected",
]);

const AUDIT_ACTION_GROUPS: Record<string, readonly string[]> = {
  upload: ["flow.created", "document.created"],
  overwrite: ["flow.replaced", "document.replaced"],
  delete: [
    "category.deleted",
    "flow.deleted",
    "flow.purged",
    "document.deleted",
    "document.purged",
    "trash.emptied",
  ],
  rename: ["category.updated", "flow.updated", "document.updated"],
  trash: ["category.trashed", "flow.trashed", "document.trashed"],
  restore: ["trash.restored", "flow.version_restored", "document.version_restored"],
  move: ["items.moved"],
  copy: ["items.copied"],
  backup: ["backup.exported", "backup.prepared", "backup.restored"],
  user: [
    "user.created",
    "user.role_changed",
    "user.access_granted",
    "user.access_revoked",
    "user.deleted",
    "user.profile_updated",
  ],
};

/** Audit events older than this are deleted. */
export const AUDIT_RETENTION_MONTHS = 6;
const AUDIT_PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AuditService implements OnModuleInit, OnModuleDestroy {
  private pruneTimer: NodeJS.Timeout | null = null;

  constructor(private readonly database: DatabaseService) {}

  onModuleInit() {
    this.pruneExpired();
    this.pruneTimer = setInterval(() => this.pruneExpired(), AUDIT_PRUNE_INTERVAL_MS);
    this.pruneTimer.unref();
  }

  onModuleDestroy() {
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
  }

  /** Deletes audit events older than the retention window and returns how many were removed. */
  pruneExpired(now = new Date()) {
    const cutoff = new Date(now);
    cutoff.setMonth(cutoff.getMonth() - AUDIT_RETENTION_MONTHS);
    return this.database.db.prepare("DELETE FROM audit_events WHERE created_at < ?").run(cutoff.toISOString()).changes;
  }

  record(input: AuditRecordInput) {
    if (!AUDIT_ACTIONS.has(input.action)) {
      throw new Error("Audit action is not allowlisted.");
    }
    const metadataJson = JSON.stringify(this.sanitizeMetadata(input.metadata ?? {}));
    this.database.db.prepare(`
      INSERT INTO audit_events (id, actor_id, action, entity_kind, entity_id, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      randomUUID(),
      input.actorId,
      input.action,
      input.entityKind,
      input.entityId ?? null,
      metadataJson,
      new Date().toISOString(),
    );
  }

  recordUserAction(user: AuthUser, action: AuditAction, entityId: string | null, metadata?: Record<string, unknown>) {
    this.record({ actorId: user.id, action, entityKind: "user", entityId, metadata });
  }

  list(input: AuditListInput) {
    const offset = (input.page - 1) * input.limit;
    const conditions: string[] = [];
    const parameters: unknown[] = [];
    const actionFilters = resolveAuditActionFilter(input.action);
    if (actionFilters.length === 1) {
      conditions.push("events.action = ?");
      parameters.push(actionFilters[0]);
    } else if (actionFilters.length > 1) {
      conditions.push(`events.action IN (${actionFilters.map(() => "?").join(", ")})`);
      parameters.push(...actionFilters);
    }
    if (input.entityKind) {
      conditions.push("events.entity_kind = ?");
      parameters.push(input.entityKind);
    }
    if (input.entityId) {
      conditions.push("events.entity_id = ?");
      parameters.push(input.entityId);
    }
    if (input.actorId) {
      conditions.push("events.actor_id = ?");
      parameters.push(input.actorId);
    }
    if (input.from) {
      conditions.push("events.created_at >= ?");
      parameters.push(input.from);
    }
    if (input.to) {
      conditions.push("events.created_at <= ?");
      parameters.push(input.to);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const total = (this.database.db.prepare(`SELECT COUNT(*) AS count FROM audit_events events ${where}`).get(...parameters) as { count: number }).count;
    const rows = this.database.db.prepare(`
      SELECT
        events.id,
        events.action,
        events.entity_kind AS entityKind,
        events.entity_id AS entityId,
        events.metadata_json AS metadataJson,
        events.created_at AS createdAt,
        events.actor_id AS actorId,
        users.email AS actorEmail
      FROM audit_events events
      INNER JOIN users ON users.id = events.actor_id
      ${where}
      ORDER BY events.created_at DESC
      LIMIT ? OFFSET ?
    `).all(...parameters, input.limit, offset) as Array<{
      id: string;
      action: string;
      entityKind: AuditEntityKind;
      entityId: string | null;
      metadataJson: string;
      createdAt: string;
      actorId: string;
      actorEmail: string;
    }>;

    return {
      page: input.page,
      limit: input.limit,
      total,
      items: rows.map((row) => ({
        id: row.id,
        action: row.action,
        entityKind: row.entityKind,
        entityId: row.entityId,
        metadata: parseMetadata(row.metadataJson),
        createdAt: row.createdAt,
        actor: { id: row.actorId, email: row.actorEmail },
      })),
    };
  }

  private sanitizeMetadata(metadata: Record<string, unknown>) {
    const safe: Record<string, string | number | boolean | null> = {};
    for (const [key, value] of Object.entries(metadata)) {
      if (!SAFE_KEY.test(key) || /content|body|secret|token|password|buffer|path/i.test(key)) {
        continue;
      }
      if (typeof value === "string") {
        safe[key] = value.slice(0, 300);
      } else if (typeof value === "number" && Number.isFinite(value)) {
        safe[key] = value;
      } else if (typeof value === "boolean" || value === null) {
        safe[key] = value;
      }
    }
    const serialized = JSON.stringify(safe);
    return Buffer.byteLength(serialized, "utf8") <= MAX_METADATA_BYTES
      ? safe
      : { truncated: true };
  }
}

function resolveAuditActionFilter(value?: string) {
  const requested = value?.split(",").map((part) => part.trim()).filter(Boolean) ?? [];
  return [...new Set(requested.flatMap((part) => AUDIT_ACTION_GROUPS[part] ?? [part]))];
}

function parseMetadata(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}
