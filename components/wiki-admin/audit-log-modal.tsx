"use client";

import { CaretDown, CheckCircle, ClipboardText, Funnel, SpinnerGap, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { apiRequest } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { formatDate } from "@/lib/wiki-formatters";
import type { WikiAuditEntityKind, WikiAuditItem } from "@/lib/wiki-types";

type AuditLogModalProps = {
  entityKind?: WikiAuditEntityKind;
  entityId?: string;
  label?: string;
  onClose: () => void;
  page?: boolean;
};

const auditActionOptions = [
  { value: "", label: "Tất cả hành động" },
  { value: "upload", label: "Tải" },
  { value: "overwrite", label: "Ghi đè" },
  { value: "delete", label: "Xoá" },
  { value: "rename", label: "Đổi tên" },
  { value: "trash", label: "Đưa vào Thùng rác" },
  { value: "restore", label: "Khôi phục" },
  { value: "move", label: "Di chuyển" },
  { value: "copy", label: "Sao chép" },
  { value: "backup", label: "Sao lưu" },
  { value: "user", label: "Quản trị người dùng" },
] as const;

const auditEntityKindOptions = [
  { value: "", label: "Tất cả" },
  { value: "category", label: "Thư mục" },
  { value: "flow", label: "Tệp" },
  { value: "document", label: "Tệp" },
  { value: "user", label: "Người dùng" },
  { value: "backup", label: "Bản sao lưu" },
] as const;

const AUDIT_PAGE_SIZE = 30;
const AUDIT_POLL_INTERVAL_MS = 15_000;

type AuditPageResponse = {
  page: number;
  limit: number;
  total: number;
  items: WikiAuditItem[];
};

type AuditFilterSelectProps = {
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string) => void;
  ariaLabel: string;
};

function AuditFilterSelect({ value, options, onChange, ariaLabel }: AuditFilterSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const selectedOption = options[selectedIndex] ?? options[0];

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const focusOption = (index: number) => {
    optionRefs.current[index]?.focus();
  };

  const openMenu = () => {
    setOpen(true);
    window.requestAnimationFrame(() => focusOption(selectedIndex));
  };

  const closeMenu = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const selectOption = (nextValue: string) => {
    onChange(nextValue);
    closeMenu();
  };

  return (
    <div className="wiki-audit-filter-select" ref={rootRef}>
      <button
        ref={triggerRef}
        className="wiki-audit-filter-trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (!open) openMenu();
          }
        }}
      >
        <span className="wiki-audit-filter-trigger-copy">{selectedOption?.label}</span>
        <CaretDown className={`wiki-audit-filter-caret${open ? " is-open" : ""}`} size={18} weight="bold" aria-hidden="true" />
      </button>
      {open ? (
        <div className="wiki-audit-filter-menu" id={listboxId} role="listbox" aria-label={ariaLabel}>
          {options.map((option, index) => (
            <button
              ref={(node) => {
                optionRefs.current[index] = node;
              }}
              className={`wiki-audit-filter-option${option.value === value ? " is-selected" : ""}`}
              key={option.value || "all"}
              type="button"
              role="option"
              aria-selected={option.value === value}
              onClick={() => selectOption(option.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  selectOption(option.value);
                } else if (event.key === "ArrowDown") {
                  event.preventDefault();
                  focusOption((index + 1) % options.length);
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  focusOption((index - 1 + options.length) % options.length);
                } else if (event.key === "Home") {
                  event.preventDefault();
                  focusOption(0);
                } else if (event.key === "End") {
                  event.preventDefault();
                  focusOption(options.length - 1);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  closeMenu();
                } else if (event.key === "Tab") {
                  setOpen(false);
                }
              }}
            >
              <span>{option.label}</span>
              {option.value === value ? <CheckCircle size={18} weight="fill" aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function actionLabel(action: string, metadata: Record<string, unknown>) {
  const labels: Record<string, string> = {
    "category.created": "Tạo thư mục",
    "category.updated": "Đổi tên thư mục",
    "category.deleted": "Xoá thư mục",
    "category.trashed": "Đưa thư mục vào Thùng rác",
    "flow.created": "Tải",
    "flow.replaced": "Ghi đè",
    "flow.updated": "Đổi tên",
    "flow.deleted": "Xoá",
    "flow.trashed": "Đưa vào Thùng rác",
    "flow.purged": "Xoá vĩnh viễn",
    "flow.version_restored": "Khôi phục",
    "document.created": "Tải",
    "document.updated": "Đổi tên",
    "document.deleted": "Xoá",
    "document.trashed": "Đưa vào Thùng rác",
    "document.purged": "Xoá vĩnh viễn",
    "document.version_restored": "Khôi phục",
    "items.moved": "Di chuyển",
    "items.copied": "Sao chép",
    "backup.restored": "Khôi phục bản sao lưu",
    "backup.exported": "Sao lưu",
    "backup.prepared": "Sao lưu",
    "trash.restored": "Khôi phục từ Thùng rác",
    "trash.emptied": "Xoá vĩnh viễn trong Thùng rác",
    "user.created": "Tạo người dùng",
    "user.role_changed": "Đổi vai trò",
    "user.access_granted": "Cấp quyền",
    "user.access_revoked": "Thu hồi quyền",
    "user.profile_updated": "Cập nhật hồ sơ",
  };
  if (action === "document.updated" && metadata.contentChanged === true) return "Cập nhật nội dung";
  if (action === "flow.updated" && metadata.categoryChanged === true) return "Di chuyển";
  if (action === "flow.extracted") return "Giải nén";
  return labels[action] ?? action.replaceAll(".", " · ");
}

function metadataLabel(metadata: Record<string, unknown>) {
  const labels: Record<string, string> = {
    title: "tên",
    fileName: "tên tệp",
    originalFileName: "tên tệp gốc",
    sizeBytes: "dung lượng",
    documentType: "định dạng",
    categories: "thư mục",
    flows: "Archify",
    documents: "tài liệu",
    encrypted: "mã hoá",
    contentChanged: "nội dung thay đổi",
    categoryChanged: "thư mục thay đổi",
    displayNameChanged: "tên hiển thị thay đổi",
    avatarChanged: "ảnh đại diện thay đổi",
    role: "vai trò",
    count: "số lượng",
  };
  return Object.entries(metadata)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => `${labels[key] ?? "chi tiết"}: ${typeof value === "boolean" ? value ? "Có" : "Không" : String(value)}`)
    .join(" · ");
}

function auditQueryParams(page: number, filterKind: WikiAuditEntityKind | "", entityId: string | undefined, action: string) {
  const params = new URLSearchParams({ page: String(page), limit: String(AUDIT_PAGE_SIZE) });
  if (filterKind) params.set("entityKind", filterKind);
  if (entityId) params.set("entityId", entityId);
  if (action) params.set("action", action);
  return params;
}

function sortAuditItems(items: WikiAuditItem[]) {
  return [...items].sort((left, right) => {
    const leftTime = Date.parse(left.createdAt);
    const rightTime = Date.parse(right.createdAt);
    if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    if (Number.isFinite(leftTime) !== Number.isFinite(rightTime)) {
      return Number.isFinite(leftTime) ? -1 : 1;
    }
    return left.id.localeCompare(right.id);
  });
}

function mergeAuditItems(current: WikiAuditItem[], incoming: WikiAuditItem[]) {
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  return sortAuditItems([...byId.values()]);
}

function scrollTerminalToLatest(node: HTMLDivElement, behavior: ScrollBehavior = "auto") {
  node.scrollTo({ top: node.scrollHeight, behavior });
}

export function AuditLogModal({ entityKind, entityId, label, onClose, page = false }: AuditLogModalProps) {
  const [filterKind, setFilterKind] = useState<WikiAuditEntityKind | "">(entityKind ?? "");
  const [action, setAction] = useState("");
  const [items, setItems] = useState<WikiAuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [following, setFollowing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const terminalScrollRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<WikiAuditItem[]>([]);
  const nextOlderPageRef = useRef(2);
  const loadingOlderRef = useRef(false);
  const followTerminalRef = useRef(true);
  const streamKeyRef = useRef("");
  const streamKey = `${entityId ?? ""}|${filterKind}|${action}`;

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    let initialSettled = false;

    streamKeyRef.current = streamKey;
    itemsRef.current = [];
    nextOlderPageRef.current = 2;
    loadingOlderRef.current = false;
    followTerminalRef.current = true;
    setItems([]);
    setLoading(true);
    setLoadingOlder(false);
    setHasOlder(false);
    setFollowing(true);
    setError(null);

    const applyLatestPage = (result: AuditPageResponse, initial: boolean) => {
      const current = itemsRef.current;
      const currentIds = new Set(current.map((item) => item.id));
      const nextItems = initial ? sortAuditItems(result.items) : mergeAuditItems(current, result.items);
      const receivedNewItem = !initial && result.items.some((item) => !currentIds.has(item.id));
      itemsRef.current = nextItems;
      setItems(nextItems);
      setHasOlder(nextItems.length < result.total);
      setError(null);

      if (initial || (receivedNewItem && followTerminalRef.current)) {
        window.requestAnimationFrame(() => {
          if (!disposed && terminalScrollRef.current) {
            scrollTerminalToLatest(terminalScrollRef.current);
          }
        });
      }
    };

    const loadInitial = async () => {
      try {
        const result = await apiRequest<AuditPageResponse>(`/audit?${auditQueryParams(1, filterKind, entityId, action).toString()}`, { signal: controller.signal });
        if (!controller.signal.aborted) applyLatestPage(result, true);
      } catch (requestError: unknown) {
        if (!controller.signal.aborted) {
          setError(wikiErrorMessage(requestError, "Không thể tải nhật ký thay đổi."));
        }
      } finally {
        initialSettled = true;
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    const pollLatest = async () => {
      if (!initialSettled || controller.signal.aborted) return;
      try {
        const result = await apiRequest<AuditPageResponse>(`/audit?${auditQueryParams(1, filterKind, entityId, action).toString()}`, { signal: controller.signal });
        if (!controller.signal.aborted) applyLatestPage(result, false);
      } catch (requestError: unknown) {
        if (!controller.signal.aborted && itemsRef.current.length === 0) {
          setError(wikiErrorMessage(requestError, "Không thể cập nhật nhật ký thay đổi."));
        }
      }
    };

    void loadInitial();
    const pollTimer = window.setInterval(() => void pollLatest(), AUDIT_POLL_INTERVAL_MS);
    return () => {
      disposed = true;
      controller.abort();
      window.clearInterval(pollTimer);
    };
  }, [action, entityId, filterKind, streamKey]);

  const loadOlder = async () => {
    if (!hasOlder || loadingOlderRef.current) return;
    const requestedStreamKey = streamKeyRef.current;
    const node = terminalScrollRef.current;
    const previousHeight = node?.scrollHeight ?? 0;
    const previousTop = node?.scrollTop ?? 0;
    const pageNumber = nextOlderPageRef.current;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const result = await apiRequest<AuditPageResponse>(`/audit?${auditQueryParams(pageNumber, filterKind, entityId, action).toString()}`);
      if (streamKeyRef.current !== requestedStreamKey) return;
      const nextItems = mergeAuditItems(itemsRef.current, result.items);
      itemsRef.current = nextItems;
      nextOlderPageRef.current = pageNumber + 1;
      setItems(nextItems);
      setHasOlder(nextItems.length < result.total);
      setError(null);
      window.requestAnimationFrame(() => {
        if (node) {
          node.scrollTop = previousTop + node.scrollHeight - previousHeight;
        }
      });
    } catch (requestError: unknown) {
      setError(wikiErrorMessage(requestError, "Không thể tải thêm nhật ký cũ."));
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  };

  const handleTerminalScroll = () => {
    const node = terminalScrollRef.current;
    if (!node) return;
    const isAtLatest = node.scrollHeight - node.scrollTop - node.clientHeight <= 28;
    followTerminalRef.current = isAtLatest;
    setFollowing((current) => current === isAtLatest ? current : isAtLatest);
  };

  const jumpToLatest = () => {
    followTerminalRef.current = true;
    setFollowing(true);
    window.requestAnimationFrame(() => {
      if (terminalScrollRef.current) scrollTerminalToLatest(terminalScrollRef.current, "smooth");
    });
  };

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
          {items.map((item) => (
            <article className="wiki-audit-terminal-line" key={item.id}>
              <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
              <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
              <span className="wiki-audit-terminal-actor">{item.actor.email}</span>
              <strong>{actionLabel(item.action, item.metadata)}</strong>
              {metadataLabel(item.metadata) ? <span className="wiki-audit-terminal-meta">{metadataLabel(item.metadata)}</span> : null}
            </article>
          ))}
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
