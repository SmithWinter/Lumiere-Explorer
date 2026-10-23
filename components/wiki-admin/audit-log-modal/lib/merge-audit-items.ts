import type { WikiAuditItem } from "@/lib/wiki-types";
import { sortAuditItems } from "./sort-audit-items";

export function mergeAuditItems(current: WikiAuditItem[], incoming: WikiAuditItem[]) {
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  return sortAuditItems([...byId.values()]);
}
