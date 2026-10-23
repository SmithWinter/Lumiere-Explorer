import { formatDate } from "@/lib/wiki-formatters";
import type { WikiAuditItem } from "@/lib/wiki-types";
import { actionLabel } from "../lib/action-label";
import { metadataLabel } from "../lib/metadata-label";

export function AuditLine({ item }: { item: WikiAuditItem }) {
  return (
    <article className="wiki-audit-terminal-line" key={item.id}>
      <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
      <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
      <span className="wiki-audit-terminal-actor">{item.actor.email}</span>
      <strong>{actionLabel(item.action, item.metadata)}</strong>
      {metadataLabel(item.metadata) ? <span className="wiki-audit-terminal-meta">{metadataLabel(item.metadata)}</span> : null}
    </article>
  );
}
