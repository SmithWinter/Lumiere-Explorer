import type { TrashRow } from "../types";

export function trashRowKey(row: Pick<TrashRow, "kind" | "id">) {
  return `${row.kind}:${row.id}`;
}
