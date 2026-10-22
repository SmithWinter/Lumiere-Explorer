"use client";

import { ArrowLeft, ArrowRight, ArrowUUpLeft, CaretRight, FileImage, FilePdf, FileText, FolderOpen, MagnifyingGlass, SpinnerGap, Trash, WarningCircle, X } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { WikiConfirmModal, type WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { WikiAdminContextMenu, type WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";
import { apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import type { WikiDocumentType, WikiTrashData } from "@/lib/wiki-types";

type TrashItemKind = "category" | "flow" | "document";

type TrashModalProps = {
  onClose: () => void;
  onChanged: (data: WikiTrashData) => void;
  onUnauthorized: (message: string) => void;
  page?: boolean;
};

type TrashRow = {
  kind: TrashItemKind;
  id: string;
  label: string;
  parentId?: string | null;
  categoryId?: string | null;
  documentType?: WikiDocumentType;
  locationLabel: string;
  trashedAt: string;
  sizeBytes?: number;
};

type TrashTreeNode = TrashRow & {
  children: TrashTreeNode[];
};

type TrashContextMenuState = {
  x: number;
  y: number;
  row: TrashRow;
};

type TrashNavigationState = {
  entries: Array<string | null>;
  index: number;
};

function countTrashFiles(node: TrashTreeNode): number {
  return node.children.reduce(
    (total, child) => total + (child.kind === "category" ? countTrashFiles(child) : 1),
    0,
  );
}

function renderTrashIcon(row: TrashRow): ReactNode {
  if (row.kind === "category") {
    return <FolderOpen size={21} weight="duotone" />;
  }
  if (row.kind === "document" && row.documentType === "pdf") {
    return <FilePdf size={21} weight="duotone" />;
  }
  if (row.kind === "document" && row.documentType === "image") {
    return <FileImage size={21} weight="duotone" />;
  }
  return <FileText size={21} weight="duotone" />;
}

function trashRowKey(row: Pick<TrashRow, "kind" | "id">) {
  return `${row.kind}:${row.id}`;
}

export function TrashModal({ onClose, onChanged, onUnauthorized, page = false }: TrashModalProps) {
  const [data, setData] = useState<WikiTrashData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<WikiConfirmRequest | null>(null);
  const [contextMenu, setContextMenu] = useState<TrashContextMenuState | null>(null);
  const [currentTrashCategoryId, setCurrentTrashCategoryId] = useState<string | null>(null);
  const [trashNavigation, setTrashNavigation] = useState<TrashNavigationState>({ entries: [null], index: 0 });
  const [trashQuery, setTrashQuery] = useState("");
  const [selectedTrashKeys, setSelectedTrashKeys] = useState<Set<string>>(new Set());
  const trashNavigationRef = useRef(trashNavigation);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const loadTrash = async (): Promise<WikiTrashData | null> => {
    setLoading(true);
    try {
      const nextData = await apiRequest<WikiTrashData>("/wiki/trash");
      setData(nextData);
      return nextData;
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onUnauthorized("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể tải Thùng rác."));
      }
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTrash();
  }, []);

  const rows = useMemo<TrashRow[]>(() => {
    if (!data) {
      return [];
    }
    return [
      ...data.categories.map((item) => ({
        kind: "category" as const,
        id: item.id,
        label: item.label,
        parentId: item.parentId,
        locationLabel: item.locationLabel,
        trashedAt: item.trashedAt,
      })),
      ...data.flows.map((item) => ({
        kind: "flow" as const,
        id: item.id,
        label: item.title,
        categoryId: item.categoryId,
        locationLabel: item.locationLabel,
        trashedAt: item.trashedAt,
        sizeBytes: item.sizeBytes,
      })),
      ...data.documents.map((item) => ({
        kind: "document" as const,
        id: item.id,
        label: item.title,
        categoryId: item.categoryId,
        documentType: item.documentType,
        locationLabel: item.locationLabel,
        trashedAt: item.trashedAt,
        sizeBytes: item.sizeBytes,
      })),
    ];
  }, [data]);

  const trashTree = useMemo<TrashTreeNode[]>(() => {
    const nodes = rows.map((row) => ({ ...row, children: [] }));
    const categoryNodes = new Map<string, TrashTreeNode>();
    const roots: TrashTreeNode[] = [];

    for (const node of nodes) {
      if (node.kind === "category") {
        categoryNodes.set(node.id, node);
      }
    }

    const wouldCreateCycle = (node: TrashTreeNode, parent: TrashTreeNode) => {
      const visited = new Set<string>();
      let current: TrashTreeNode | undefined = parent;
      while (current && !visited.has(current.id)) {
        if (current.id === node.id) {
          return true;
        }
        visited.add(current.id);
        current = current.parentId ? categoryNodes.get(current.parentId) : undefined;
      }
      return false;
    };

    for (const node of nodes) {
      const parentId = node.kind === "category" ? node.parentId : node.categoryId;
      const parent = parentId ? categoryNodes.get(parentId) : undefined;
      if (parent && !wouldCreateCycle(node, parent)) {
        parent.children.push(node);
      } else {
        roots.push(node);
      }
    }

    const sortNodes = (left: TrashTreeNode, right: TrashTreeNode) => {
      const kindOrder = Number(left.kind !== "category") - Number(right.kind !== "category");
      return kindOrder || left.label.localeCompare(right.label, "vi", { sensitivity: "base" });
    };
    const sortTree = (tree: TrashTreeNode[]) => {
      tree.sort(sortNodes);
      for (const node of tree) {
        sortTree(node.children);
      }
      return tree;
    };

    return sortTree(roots);
  }, [rows]);

  const trashCategoryMap = useMemo(() => {
    const categoryMap = new Map<string, TrashTreeNode>();
    const visit = (nodes: TrashTreeNode[]) => {
      for (const node of nodes) {
        if (node.kind === "category") {
          categoryMap.set(node.id, node);
        }
        visit(node.children);
      }
    };
    visit(trashTree);
    return categoryMap;
  }, [trashTree]);

  const currentTrashPath = useMemo(() => {
    const path: TrashTreeNode[] = [];
    const visited = new Set<string>();
    let current = currentTrashCategoryId ? trashCategoryMap.get(currentTrashCategoryId) : undefined;
    while (current && !visited.has(current.id)) {
      path.unshift(current);
      visited.add(current.id);
      current = current.parentId ? trashCategoryMap.get(current.parentId) : undefined;
    }
    return path;
  }, [currentTrashCategoryId, trashCategoryMap]);

  const currentTrashNodes = currentTrashCategoryId
    ? trashCategoryMap.get(currentTrashCategoryId)?.children ?? []
    : trashTree;
  const visibleTrashNodes = useMemo(() => {
    const normalizedQuery = trashQuery.trim().toLocaleLowerCase("vi");
    if (!normalizedQuery) {
      return currentTrashNodes;
    }
    return currentTrashNodes.filter((node) => [
      node.label,
      node.locationLabel,
      node.kind === "category" ? "thư mục" : "tệp",
    ].some((value) => value.toLocaleLowerCase("vi").includes(normalizedQuery)));
  }, [currentTrashNodes, trashQuery]);
  const currentTrashNodeKeys = useMemo(
    () => new Set(currentTrashNodes.map((node) => trashRowKey(node))),
    [currentTrashNodes],
  );
  const selectedTrashNodes = useMemo(
    () => visibleTrashNodes.filter((node) => selectedTrashKeys.has(trashRowKey(node))),
    [selectedTrashKeys, visibleTrashNodes],
  );
  const selectedTrashCount = selectedTrashNodes.length;
  const allVisibleTrashSelected = visibleTrashNodes.length > 0 && selectedTrashCount === visibleTrashNodes.length;
  const someVisibleTrashSelected = selectedTrashCount > 0 && !allVisibleTrashSelected;

  useEffect(() => {
    setSelectedTrashKeys((current) => {
      const next = new Set([...current].filter((key) => currentTrashNodeKeys.has(key)));
      return next.size === current.size ? current : next;
    });
  }, [currentTrashNodeKeys]);

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleTrashSelected;
    }
  }, [someVisibleTrashSelected]);

  useEffect(() => {
    setSelectedTrashKeys(new Set());
  }, [trashQuery]);

  useEffect(() => {
    trashNavigationRef.current = trashNavigation;
  }, [trashNavigation]);

  useEffect(() => {
    if (!currentTrashCategoryId || trashCategoryMap.has(currentTrashCategoryId)) {
      return;
    }
    const rootNavigation = { entries: [null], index: 0 } satisfies TrashNavigationState;
    setCurrentTrashCategoryId(null);
    trashNavigationRef.current = rootNavigation;
    setTrashNavigation(rootNavigation);
  }, [currentTrashCategoryId, trashCategoryMap]);

  const navigateToTrashCategory = (categoryId: string | null) => {
    if (categoryId === currentTrashCategoryId) {
      return;
    }
    const current = trashNavigationRef.current;
    const entries = current.entries.slice(0, current.index + 1);
    const nextNavigation = { entries: [...entries, categoryId], index: entries.length } satisfies TrashNavigationState;
    trashNavigationRef.current = nextNavigation;
    setTrashNavigation(nextNavigation);
    setCurrentTrashCategoryId(categoryId);
    setContextMenu(null);
  };

  const handleTrashBack = () => {
    const current = trashNavigationRef.current;
    if (current.index === 0) {
      return;
    }
    const index = current.index - 1;
    const nextNavigation = { ...current, index };
    trashNavigationRef.current = nextNavigation;
    setTrashNavigation(nextNavigation);
    setCurrentTrashCategoryId(current.entries[index]);
    setContextMenu(null);
  };

  const handleTrashForward = () => {
    const current = trashNavigationRef.current;
    if (current.index >= current.entries.length - 1) {
      return;
    }
    const index = current.index + 1;
    const nextNavigation = { ...current, index };
    trashNavigationRef.current = nextNavigation;
    setTrashNavigation(nextNavigation);
    setCurrentTrashCategoryId(current.entries[index]);
    setContextMenu(null);
  };

  const toggleTrashSelection = (row: TrashRow) => {
    setSelectedTrashKeys((current) => {
      const next = new Set(current);
      const key = trashRowKey(row);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const toggleAllTrashSelection = () => {
    setSelectedTrashKeys((current) => {
      const next = new Set(current);
      if (allVisibleTrashSelected) {
        visibleTrashNodes.forEach((node) => next.delete(trashRowKey(node)));
      } else {
        visibleTrashNodes.forEach((node) => next.add(trashRowKey(node)));
      }
      return next;
    });
  };

  const executeRestore = async (selectedRows: TrashRow[]) => {
    if (selectedRows.length === 0) {
      return;
    }
    const key = selectedRows.length === 1 ? `restore:${selectedRows[0].kind}:${selectedRows[0].id}` : "restore-selection";
    setBusyKey(key);
    try {
      for (const row of selectedRows) {
        await apiRequest(`/wiki/trash/restore`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: row.kind, id: row.id }),
        });
      }
      const nextData = await loadTrash();
      setSelectedTrashKeys(new Set());
      if (nextData) {
        onChanged(nextData);
      }
      showWikiToast(
        selectedRows.length === 1
          ? `Đã khôi phục ${selectedRows[0].kind === "category" ? "thư mục" : "tệp"} "${selectedRows[0].label}".`
          : `Đã khôi phục ${selectedRows.length} mục đã chọn.`,
        "success",
      );
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onUnauthorized("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, selectedRows.length === 1 ? "Không thể khôi phục mục trong Thùng rác." : "Không thể khôi phục các mục đã chọn trong Thùng rác."));
      }
    } finally {
      setBusyKey(null);
    }
  };

  const executePurge = async (selectedRows?: TrashRow[]) => {
    if (selectedRows && selectedRows.length === 0) {
      return;
    }
    const key = selectedRows
      ? selectedRows.length === 1 ? `purge:${selectedRows[0].kind}:${selectedRows[0].id}` : "purge-selection"
      : "empty";
    setBusyKey(key);
    try {
      if (selectedRows) {
        for (const row of selectedRows) {
          await apiRequest(`/wiki/trash/items/${row.kind}/${encodeURIComponent(row.id)}`, { method: "DELETE" });
        }
      } else {
        await apiRequest("/wiki/trash", { method: "DELETE" });
      }
      const nextData = await loadTrash();
      setSelectedTrashKeys(new Set());
      if (nextData) {
        onChanged(nextData);
      }
      showWikiToast(
        selectedRows
          ? selectedRows.length === 1 ? `Đã xoá vĩnh viễn "${selectedRows[0].label}".` : `Đã xoá vĩnh viễn ${selectedRows.length} mục đã chọn.`
          : "Đã làm trống Thùng rác.",
        "success",
      );
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onUnauthorized("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, selectedRows ? "Không thể xoá vĩnh viễn các mục đã chọn trong Thùng rác." : "Không thể xoá vĩnh viễn mục trong Thùng rác."));
      }
    } finally {
      setBusyKey(null);
    }
  };

  const requestPurge = (row: TrashRow) => {
    setConfirmRequest({
      title: `Xoá vĩnh viễn "${row.label}"?`,
      message: row.kind === "category"
        ? "Thư mục này và toàn bộ thư mục/tệp bên trong sẽ bị xoá vĩnh viễn. Không thể khôi phục sau bước này."
        : "Mục này và dữ liệu lưu trữ của nó sẽ bị xoá vĩnh viễn. Không thể khôi phục sau bước này.",
      confirmLabel: "Xoá vĩnh viễn",
      cancelLabel: "Giữ lại trong Thùng rác",
      tone: "danger",
      onConfirm: () => executePurge([row]),
    });
  };

  const requestRestoreSelection = (rows: TrashRow[] = selectedTrashNodes) => {
    if (rows.length > 0) {
      void executeRestore(rows);
    }
  };

  const requestPurgeSelection = (rows: TrashRow[] = selectedTrashNodes) => {
    if (rows.length === 0) {
      return;
    }
    setConfirmRequest({
      title: `Xoá vĩnh viễn ${rows.length} mục đã chọn?`,
      message: "Các thư mục đã chọn và toàn bộ nội dung bên trong sẽ bị xoá vĩnh viễn. Không thể khôi phục sau bước này.",
      confirmLabel: "Xoá vĩnh viễn mục đã chọn",
      cancelLabel: "Giữ lại trong Thùng rác",
      tone: "danger",
      onConfirm: () => executePurge(rows),
    });
  };

  const requestEmpty = () => {
    setConfirmRequest({
      title: "Làm trống Thùng rác?",
      message: `Toàn bộ ${rows.length} mục trong Thùng rác sẽ bị xoá vĩnh viễn. Không thể khôi phục sau bước này.`,
      confirmLabel: "Làm trống Thùng rác",
      cancelLabel: "Huỷ",
      tone: "danger",
      onConfirm: () => executePurge(),
    });
  };

  const busy = Boolean(busyKey) || loading;
  const handleTrashContextMenu = (event: ReactMouseEvent<HTMLDivElement>, row: TrashRow) => {
    event.preventDefault();
    event.stopPropagation();
    const menuWidth = 270;
    const menuHeight = 112;
    setContextMenu({
      row,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)),
    });
  };

  const contextMenuItems = (): WikiAdminContextMenuItem[] => {
    if (!contextMenu) {
      return [];
    }

    const { row } = contextMenu;
    const itemBusy = busyKey === `restore:${row.kind}:${row.id}` || busyKey === `purge:${row.kind}:${row.id}`;
    const contextRows = selectedTrashKeys.has(trashRowKey(row)) && selectedTrashNodes.length > 1
      ? selectedTrashNodes
      : [row];
    const isGroupedSelection = contextRows.length > 1;
    return [
      {
        id: "restore-trash-item",
        label: isGroupedSelection ? "Khôi phục mục đã chọn" : "Khôi phục",
        icon: <ArrowUUpLeft size={18} weight="duotone" aria-hidden="true" />,
        disabled: busy || itemBusy,
        onSelect: () => requestRestoreSelection(contextRows),
      },
      {
        id: "purge-trash-item",
        label: isGroupedSelection ? "Xoá vĩnh viễn mục đã chọn" : "Xoá vĩnh viễn",
        icon: <WarningCircle size={18} weight="duotone" aria-hidden="true" />,
        disabled: busy || itemBusy,
        onSelect: () => isGroupedSelection ? requestPurgeSelection(contextRows) : requestPurge(row),
      },
    ];
  };

  return (
    <>
      <AdminCommandModal
        eyebrow="Finder · Thùng rác"
        title="Thùng rác"
        icon={<Trash size={22} weight="duotone" />}
        busy={busy}
        onClose={onClose}
        closeLabel="Đóng Thùng rác"
        className="wiki-trash-modal"
        page={page}
      >
        <div className="wiki-directory-browser-toolbar wiki-trash-browser-toolbar">
          <div className="wiki-directory-toolbar-primary">
            <label className="wiki-search-field wiki-directory-search-field">
              <MagnifyingGlass size={20} weight="duotone" aria-hidden="true" />
              <span className="sr-only">Tìm trong Thùng rác</span>
              <input value={trashQuery} onChange={(event) => setTrashQuery(event.target.value)} placeholder="Tìm trong Thùng rác..." type="search" />
              {trashQuery ? (
                <button className="wiki-search-clear" type="button" onClick={() => setTrashQuery("")} aria-label="Xoá tìm kiếm Thùng rác">
                  <X size={17} weight="bold" aria-hidden="true" />
                </button>
              ) : null}
            </label>
            <span className="wiki-directory-summary">
              {trashQuery ? `${visibleTrashNodes.length}/${currentTrashNodes.length} mục` : `${currentTrashNodes.length} mục`}
            </span>
            <div className="wiki-directory-toolbar-actions" aria-label="Thao tác Thùng rác">
              {visibleTrashNodes.length > 0 ? (
                <label className="wiki-trash-select-all wiki-directory-toolbar-action">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allVisibleTrashSelected}
                    onChange={toggleAllTrashSelection}
                    disabled={busy}
                    aria-label="Chọn tất cả mục đang hiển thị"
                  />
                  <span>Chọn tất cả</span>
                  {selectedTrashCount > 0 ? <small>{selectedTrashCount} đã chọn</small> : null}
                </label>
              ) : null}
              <button className="wiki-danger-button wiki-directory-toolbar-action wiki-trash-selection-button" type="button" onClick={requestEmpty} disabled={busy || rows.length === 0}>
                <Trash size={18} weight="duotone" /> Làm trống Thùng rác
              </button>
            </div>
          </div>
          <div className="wiki-directory-toolbar-navigation wiki-trash-navigation">
            <div className="wiki-directory-history wiki-trash-history" aria-label="Lịch sử điều hướng Thùng rác">
              <button className="wiki-directory-back" type="button" onClick={handleTrashBack} disabled={busy || trashNavigation.index === 0} aria-label="Quay lại thư mục trước" title="Quay lại">
                <ArrowLeft size={19} weight="bold" aria-hidden="true" />
                <span>Quay lại</span>
              </button>
              <button className="wiki-directory-forward" type="button" onClick={handleTrashForward} disabled={busy || trashNavigation.index >= trashNavigation.entries.length - 1} aria-label="Tiến tới thư mục sau" title="Tiến tới">
                <span>Tiến tới</span>
                <ArrowRight size={19} weight="bold" aria-hidden="true" />
              </button>
            </div>
            <nav className="wiki-directory-breadcrumb wiki-trash-breadcrumb" aria-label="Đường dẫn Thùng rác">
              <button className={currentTrashCategoryId ? "" : "is-current"} type="button" onClick={() => navigateToTrashCategory(null)} aria-current={!currentTrashCategoryId ? "page" : undefined}>
                <Trash size={18} weight="duotone" aria-hidden="true" />
                <span>Thùng rác</span>
              </button>
              {currentTrashPath.map((category, index) => {
                const isCurrent = index === currentTrashPath.length - 1;
                return (
                  <span className="wiki-trash-breadcrumb-segment" key={category.id}>
                    <CaretRight size={15} weight="bold" aria-hidden="true" />
                    <button className={isCurrent ? "is-current" : ""} type="button" onClick={() => navigateToTrashCategory(category.id)} aria-current={isCurrent ? "page" : undefined}>
                      <FolderOpen size={18} weight="duotone" aria-hidden="true" />
                      <span>{category.label}</span>
                    </button>
                  </span>
                );
              })}
            </nav>
            {selectedTrashCount > 0 ? <span className="wiki-directory-selection-summary" role="status">{selectedTrashCount} mục đã chọn</span> : null}
          </div>
        </div>
        {loading ? <div className="wiki-trash-empty"><SpinnerGap className="wiki-spin" size={28} /><span>Đang tải Thùng rác…</span></div> : null}
        {!loading && rows.length === 0 ? <div className="wiki-trash-empty"><Trash size={34} weight="duotone" /><strong>Thùng rác đang trống</strong><span>Các tệp và thư mục bị xoá sẽ xuất hiện ở đây.</span></div> : null}
        {!loading && rows.length > 0 ? (
          <div className={"wiki-directory-items wiki-trash-list wiki-trash-grid" + (visibleTrashNodes.length === 0 ? " is-empty" : "")} role="list" aria-label={currentTrashCategoryId ? (currentTrashPath.at(-1)?.label ?? "Thùng rác") : "Các mục trong Thùng rác"}>
            {visibleTrashNodes.map((node) => {
              const itemBusy = busyKey === `restore:${node.kind}:${node.id}` || busyKey === `purge:${node.kind}:${node.id}`;
              const selected = selectedTrashKeys.has(trashRowKey(node));
              return (
                <div
                  className={`wiki-trash-card${selected ? " is-selected" : ""}`}
                  data-trash-kind={node.kind}
                  data-trash-depth={currentTrashPath.length}
                  key={`${node.kind}:${node.id}`}
                  role="listitem"
                  aria-selected={selected}
                  aria-label={`${node.kind === "category" ? "Thư mục" : "Tệp"}: ${node.label}`}
                  tabIndex={0}
                  onContextMenu={(event) => handleTrashContextMenu(event, node)}
                  onDoubleClick={node.kind === "category" ? () => navigateToTrashCategory(node.id) : undefined}
                  onKeyDown={(event) => {
                    if (node.kind === "category" && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      navigateToTrashCategory(node.id);
                    }
                  }}
                >
                  <div className="wiki-trash-card-top">
                    <div className="wiki-finder-icon-tile wiki-trash-card-icon">{renderTrashIcon(node)}</div>
                    <label className="wiki-trash-card-checkbox" onClick={(event) => event.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleTrashSelection(node)}
                        disabled={busy}
                        aria-label={`Chọn ${node.kind === "category" ? "thư mục" : "tệp"} ${node.label}`}
                      />
                    </label>
                  </div>
                  {node.kind === "category" ? (
                    <span className="wiki-directory-folder-copy wiki-trash-card-folder-copy">
                      <strong title={node.label}>{node.label}</strong>
                    </span>
                  ) : (
                    <div className="wiki-trash-card-main">
                      <strong title={node.label}>{node.label}</strong>
                      <small>{node.documentType === "pdf" ? "PDF" : node.documentType === "image" ? "Hình ảnh" : node.kind === "flow" ? "Tệp" : "Markdown"}</small>
                    </div>
                  )}
                  {node.kind === "category" ? <span className="wiki-directory-count wiki-trash-card-count">{countTrashFiles(node)} tệp</span> : null}
                  {itemBusy ? <SpinnerGap className="wiki-spin wiki-trash-card-busy" size={18} aria-label="Đang xử lý" /> : null}
                </div>
              );
            })}
            {visibleTrashNodes.length === 0 ? (
              <div className="wiki-trash-directory-empty" role="status">
                <FolderOpen size={28} weight="duotone" aria-hidden="true" />
                <strong>{trashQuery ? "Không tìm thấy mục phù hợp" : "Thư mục trống"}</strong>
                <span>{trashQuery ? "Thử tìm bằng tên tệp, thư mục hoặc vị trí gốc." : "Thư mục con và tệp trong cấp này sẽ xuất hiện tại đây."}</span>
              </div>
            ) : null}
          </div>
        ) : null}
      </AdminCommandModal>
      <WikiConfirmModal request={confirmRequest} onCancel={() => setConfirmRequest(null)} />
      {contextMenu ? (
        <WikiAdminContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenuItems()}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </>
  );
}
