import { categories, documents, flows } from "../schema";
import type { WorkspaceBackupSnapshot } from "../backup/shared/backup-types";
import type { DatabaseService } from "../database.service";

export function workspaceMatchesSnapshot(this: DatabaseService, snapshot: WorkspaceBackupSnapshot) {
  const current = this.getWorkspaceBackupSnapshot();
  const normalizeActive = (value: WorkspaceBackupSnapshot) => JSON.stringify({
    categories: value.categories.map(({ id, parentId, slug, trashedAt }) => ({ id, parentId, slug, trashedAt: trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    flows: value.flows.map(({ id, categoryId, storageKey, trashedAt }) => ({ id, categoryId, storageKey, trashedAt: trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    documents: (value.documents ?? []).map(({ id, categoryId, storageKey, trashedAt }) => ({ id, categoryId, storageKey, trashedAt: trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
  });
  if (normalizeActive(current) !== normalizeActive(snapshot)) {
    return false;
  }
  if (snapshot.versions === undefined) {
    return true;
  }
  return JSON.stringify(current.versions?.map(({ id, entityKind, entityId, versionNumber, storageKey }) => ({ id, entityKind, entityId, versionNumber, storageKey })).sort((left, right) => left.id.localeCompare(right.id)))
    === JSON.stringify(snapshot.versions.map(({ id, entityKind, entityId, versionNumber, storageKey }) => ({ id, entityKind, entityId, versionNumber, storageKey })).sort((left, right) => left.id.localeCompare(right.id)));
}
