import type { WorkspaceBackupSnapshot } from "../shared/backup-types";

export function stableSnapshot(snapshot: WorkspaceBackupSnapshot) {
  return JSON.stringify({
    categories: snapshot.categories.map((category) => ({ ...category, trashedAt: category.trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    flows: snapshot.flows.map((flow) => ({ ...flow, trashedAt: flow.trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    documents: snapshot.documents.map((document) => ({ ...document, trashedAt: document.trashedAt ?? null })).sort((left, right) => left.id.localeCompare(right.id)),
    versions: snapshot.versions?.map(({ id, entityKind, entityId, versionNumber, storageKey }) => ({ id, entityKind, entityId, versionNumber, storageKey })).sort((left, right) => left.id.localeCompare(right.id)),
  });
}
