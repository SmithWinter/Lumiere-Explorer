"use client";

import { ClipboardText, Funnel, SpinnerGap, WarningCircle } from "@phosphor-icons/react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import type { WikiAuditEntityKind, WikiAuditItem } from "@/lib/wiki-types";
import {
  AUDIT_PAGE_SIZE,
  auditActionOptions,
  auditEntityKindOptions,
  actionLabel,
  metadataLabel,
} from "./lib/audit-helpers";
import { useAuditStream } from "./hooks/use-audit-stream";
import { AuditFilterSelect } from "./parts/audit-filter-select";
import type { AuditLogModalProps } from "./types";
import { formatDate } from "@/lib/wiki-formatters";

export function AuditLogModal({ entityKind, entityId, label, onClose, page = false }: AuditLogModalProps) {
  const {
    filterKind,
    setFilterKind,
    action,
    setAction,
    items,
    loading,
    loadingOlder,
    hasOlder,
    following,
    error,
    terminalScrollRef,
    loadOlder,
    handleTerminalScroll,
    jumpToLatest,
  } = useAuditStream(entityKind, entityId);

  return (
    <AdminCommandModal
      eyebrow="Quản trị · Kiểm soát"
      title={label ? `Nhật ký · ${label}` : "Nhật ký thay đổi"}
      icon={<ClipboardText size={22} weight="duotone" />}
      onClose={onClose}
      closeLabel="Đóng nhật ký thay đổi"
      className="wiki-audit-log-modal"
      page={page}
    >
      <div className="wiki-audit-terminal" role="log" aria-label="Terminal nhật ký thay đổi">
        <div className="wiki-audit-terminal-bar" aria-hidden="true"><span /><span /><span /><code>audit://workspace</code></div>
        <div className="wiki-audit-terminal-filters">
          <div className="wiki-audit-terminal-command">
            <span className="wiki-audit-terminal-command-prompt" aria-hidden="true">$</span>
            <code>audit --follow --page-size={AUDIT_PAGE_SIZE}</code>
            <span className={`wiki-audit-terminal-command-status${following ? " is-live" : " is-paused"}`}>{following ? "ĐANG THEO DÕI" : "TẠM DỪNG"}</span>
          </div>
          <div className="wiki-audit-log-filters">
            <div className="wiki-field">
              <span><Funnel size={14} weight="duotone" /> Loại đối tượng</span>
              <AuditFilterSelect
                value={filterKind}
                onChange={(value) => setFilterKind(value as WikiAuditEntityKind | "")}
                ariaLabel="Lọc theo loại đối tượng"
                options={auditEntityKindOptions}
              />
            </div>
            <div className="wiki-field">
              <span>Hành động</span>
              <AuditFilterSelect value={action} onChange={setAction} ariaLabel="Lọc theo hành động" options={auditActionOptions} />
            </div>
          </div>
        </div>
        <div ref={terminalScrollRef} className="wiki-audit-terminal-scroll" onScroll={handleTerminalScroll}>
          {hasOlder ? (
            <button className="wiki-audit-terminal-load-more" type="button" onClick={() => void loadOlder()} disabled={loadingOlder}>
              <span>{loadingOlder ? <SpinnerGap className="wiki-spin" size={14} aria-hidden="true" /> : "↑"} Tải thêm dòng cũ hơn</span>
              <span>{loadingOlder ? "Đang tải..." : `+${AUDIT_PAGE_SIZE} dòng`}</span>
            </button>
          ) : (
            <div className="wiki-audit-terminal-marker" aria-hidden="true">-- bắt đầu stream nhật ký --</div>
          )}
          {loading ? (
            <div className="wiki-audit-terminal-state" role="status"><SpinnerGap className="wiki-spin" size={16} /> Đang kết nối luồng nhật ký...</div>
          ) : null}
          {!loading && error && items.length === 0 ? (
            <div className="wiki-audit-terminal-state is-error" role="alert"><WarningCircle size={16} weight="duotone" /> {error}</div>
          ) : null}
          {!loading && !error && items.length === 0 ? (
            <div className="wiki-audit-terminal-state">Chưa có thay đổi phù hợp.</div>
          ) : null}
          {items.map((item) => <AuditLine key={item.id} item={item} />)}
          {error && items.length > 0 ? <div className="wiki-audit-terminal-state is-error" role="status"><WarningCircle size={16} weight="duotone" /> {error}</div> : null}
          {!following && items.length > 0 ? (
            <button className="wiki-audit-terminal-follow-button" type="button" onClick={jumpToLatest}>
              <span>↓ Có thể có dòng mới</span><span>Nhảy tới cuối</span>
            </button>
          ) : null}
        </div>
      </div>
    </AdminCommandModal>
  );
}

function AuditLine({ item }: { item: WikiAuditItem }) {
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
