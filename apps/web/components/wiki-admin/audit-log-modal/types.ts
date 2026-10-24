import type { WikiAuditEntityKind, WikiAuditItem } from "@/lib/wiki-types";

export type AuditLogModalProps = {
  entityKind?: WikiAuditEntityKind;
  entityId?: string;
  label?: string;
  onClose: () => void;
  page?: boolean;
};

export type AuditPageResponse = {
  page: number;
  limit: number;
  total: number;
  items: WikiAuditItem[];
};

export type AuditFilterSelectProps = {
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string) => void;
  ariaLabel: string;
};
