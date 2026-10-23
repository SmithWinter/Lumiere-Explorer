import type { WikiAuditEntityKind } from "@/lib/wiki-types";
import { AUDIT_PAGE_SIZE } from "../constants";

export function auditQueryParams(page: number, filterKind: WikiAuditEntityKind | "", entityId: string | undefined, action: string) {
  const params = new URLSearchParams({ page: String(page), limit: String(AUDIT_PAGE_SIZE) });
  if (filterKind) params.set("entityKind", filterKind);
  if (entityId) params.set("entityId", entityId);
  if (action) params.set("action", action);
  return params;
}
