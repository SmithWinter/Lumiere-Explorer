import type { WikiAuditList } from "@lumiere/contracts";
import type { WikiAuditEntityKind } from "@/lib/wiki-types";

export type AuditLogModalProps = {
  entityKind?: WikiAuditEntityKind;
  entityId?: string;
  label?: string;
  onClose: () => void;
  page?: boolean;
};

export type AuditPageResponse = WikiAuditList;

export type AuditFilterSelectProps = {
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string) => void;
  ariaLabel: string;
};
