"use client";

import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  Blueprint,
  CaretRight,
  CheckSquare,
  Clipboard,
  DownloadSimple,
  Eye,
  FileImage,
  FilePdf,
  FileText,
  FolderOpen,
  MagnifyingGlass,
  Plus,
  PencilSimple,
  Scissors,
  Trash,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent, type ReactElement } from "react";

import { apiUrl } from "@/lib/wiki-api";
import { collectWikiFolderDrop, type WikiFolderDropManifest } from "@/lib/wiki-folder-drop";
import {
  getCategoryPath,
  LUMIERE_ROOT_CATEGORY_LABEL,
} from "@/lib/wiki-formatters";
import { normalizeWikiSearchQuery, type WikiSearchResult } from "@/lib/wiki-search";
import type { UploadedFlow, WikiCategory, WikiDocument, WikiReaderTarget, WikiSelectionItem } from "@/lib/wiki-types";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import { WikiAdminContextMenu, type WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";

type WikiFlowDirectoryProps = {
  categories: WikiCategory[];
  uploadedFlows: UploadedFlow[];
  documents: WikiDocument[];
  query: string;
  directorySummary: string;
  onQueryChange: (value: string) => void;
  searchResults: WikiSearchResult[];
  searchLoading: boolean;
  searchError: string | null;
  searchHasMore: boolean;
  onSearchPageNext: () => void;
  isAdmin: boolean;
  onSelectCategory: (categoryId: string | null) => void;
  onAdminCommand: (command: WikiAdminCommandRequest) => void;
  onFilesDrop: (files: File[], categoryId: string | null) => void;
  onFolderDrop: (manifest: WikiFolderDropManifest, categoryId: string | null) => void;
  onDeleteCategory: (category: WikiCategory) => void;
  onDeleteFlow: (flow: UploadedFlow) => void;
  onDeleteDocument: (document: WikiDocument) => void;
  onCopySelection: () => void;
  onCutSelection: () => void;
  onPaste: (destinationCategoryId?: string | null) => void;
  pasteBlockedReasonForDestination: (destinationCategoryId: string | null) => string | null;
  onDeleteSelection: () => void;
  onOpenReader: (target: WikiReaderTarget) => void;
};

type DirectoryContextTarget =
  | { kind: "root" }
  | { kind: "category"; value: WikiCategory }
  | { kind: "flow"; value: UploadedFlow }
  | { kind: "document"; value: WikiDocument };

type DirectoryContextMenuState = {
  x: number;
  y: number;
  target: DirectoryContextTarget;
};

function selectionKey(item: WikiSelectionItem) {
  return item.kind + ":" + item.id;
}

function isEditableTarget(target: EventTarget | null) {
  return target instanceof HTMLElement
    && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

export function WikiFlowDirectory({
  categories,
  uploadedFlows,
  documents,
  query: queryInput,
  directorySummary,
  onQueryChange,
  searchResults,
  searchLoading,
  searchError,
  searchHasMore,
  onSearchPageNext,
  isAdmin,
  onSelectCategory,
  onAdminCommand,
  onFilesDrop,
  onFolderDrop,
  onDeleteCategory,
  onDeleteFlow,
  onDeleteDocument,
  onCopySelection,
  onCutSelection,
  onPaste,
  pasteBlockedReasonForDestination,
  onDeleteSelection,
  onOpenReader,
}: WikiFlowDirectoryProps) {
  const [contextMenu, setContextMenu] = useState<DirectoryContextMenuState | null>(null);
  const [isFileDragActive, setIsFileDragActive] = useState(false);
  const [isFolderScanning, setIsFolderScanning] = useState(false);
  const fileDragDepthRef = useRef(0);
  const lastSelectedItemRef = useRef<WikiSelectionItem | null>(null);
  const query = normalizeWikiSearchQuery(queryInput);
  const selectedCategoryId = useWikiWorkspaceStore((state) => state.selectedCategoryId);
  const selection = useWikiWorkspaceStore((state) => state.selection);
  const clipboard = useWikiWorkspaceStore((state) => state.clipboard);
  const setSelection = useWikiWorkspaceStore((state) => state.setSelection);
  const clearSelection = useWikiWorkspaceStore((state) => state.clearSelection);
  const navigationHistory = useWikiWorkspaceStore((state) => state.navigationHistory);
  const setNavigationHistory = useWikiWorkspaceStore((state) => state.setNavigationHistory);
  const navigationHistoryRef = useRef(navigationHistory);

  useEffect(() => {
    navigationHistoryRef.current = navigationHistory;
  }, [navigationHistory]);

  const hasDraggedFile = (event: ReactDragEvent<HTMLElement>) =>
    Array.from(event.dataTransfer.types).includes("Files");

  const handleFileDragEnter = (event: ReactDragEvent<HTMLElement>) => {
    if (!isAdmin || !hasDraggedFile(event)) {
      return;
    }
    event.preventDefault();
    fileDragDepthRef.current += 1;
    setIsFileDragActive(true);
  };

  const handleFileDragOver = (event: ReactDragEvent<HTMLElement>) => {
    if (!isAdmin || !hasDraggedFile(event)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleFileDragLeave = (event: ReactDragEvent<HTMLElement>) => {
    if (!isAdmin || !hasDraggedFile(event)) {
      return;
    }
    event.preventDefault();
    fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
    if (fileDragDepthRef.current === 0) {
      setIsFileDragActive(false);
    }
  };

  const handleFileDrop = (event: ReactDragEvent<HTMLElement>) => {
    if (!isAdmin || !hasDraggedFile(event)) {
      return;
    }
    event.preventDefault();
    fileDragDepthRef.current = 0;
    setIsFileDragActive(false);
    const items = Array.from(event.dataTransfer.items);
    const hasDirectory = items.some((item) => {
      const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => { isDirectory?: boolean } | null }).webkitGetAsEntry?.();
      return Boolean(entry?.isDirectory);
    });
    if (hasDirectory) {
      setIsFolderScanning(true);
      void collectWikiFolderDrop(items)
        .then((manifest) => onFolderDrop(manifest, selectedCategoryId))
        .catch(() => onFolderDrop({ rootName: "Thư mục", entries: [], errors: ["Không thể đọc thư mục để tải lên."], totalBytes: 0 }, selectedCategoryId))
        .finally(() => setIsFolderScanning(false));
      return;
    }

    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) {
      onFilesDrop(files, selectedCategoryId);
    }
  };

  const childrenMap = useMemo(() => {
    const map = new Map<string | null, WikiCategory[]>();
    for (const category of categories) {
      const children = map.get(category.parentId) ?? [];
      children.push(category);
      map.set(category.parentId, children);
    }
    return map;
  }, [categories]);

  const flowsByCategory = useMemo(() => {
    const map = new Map<string | null, UploadedFlow[]>();
    for (const flow of uploadedFlows) {
      const flows = map.get(flow.categoryId) ?? [];
      flows.push(flow);
      map.set(flow.categoryId, flows);
    }
    return map;
  }, [uploadedFlows]);

  const documentsByCategory = useMemo(() => {
    const map = new Map<string | null, WikiDocument[]>();
    for (const document of documents) {
      const categoryDocuments = map.get(document.categoryId) ?? [];
      categoryDocuments.push(document);
      map.set(document.categoryId, categoryDocuments);
    }
    return map;
  }, [documents]);

  const categoryFlowCounts = useMemo(() => {
    const counts = new Map<string, number>();

    const countFlows = (categoryId: string, visiting: Set<string> = new Set()): number => {
      const cached = counts.get(categoryId);
      if (cached !== undefined) {
        return cached;
      }
      if (visiting.has(categoryId)) {
        return 0;
      }

      const nextVisiting = new Set(visiting);
      nextVisiting.add(categoryId);
      const directCount = flowsByCategory.get(categoryId)?.length ?? 0;
      const childCount = (childrenMap.get(categoryId) ?? []).reduce(
        (total, child) => total + countFlows(child.id, nextVisiting),
        0,
      );
      const total = directCount + childCount;
      counts.set(categoryId, total);
      return total;
    };

    for (const category of categories) {
      countFlows(category.id);
    }
    return counts;
  }, [categories, childrenMap, flowsByCategory]);

  const categoryDocumentCounts = useMemo(() => {
    const counts = new Map<string, number>();

    const countDocuments = (categoryId: string, visiting: Set<string> = new Set()): number => {
      const cached = counts.get(categoryId);
      if (cached !== undefined) {
        return cached;
      }
      if (visiting.has(categoryId)) {
        return 0;
      }

      const nextVisiting = new Set(visiting);
      nextVisiting.add(categoryId);
      const directCount = documentsByCategory.get(categoryId)?.length ?? 0;
      const childCount = (childrenMap.get(categoryId) ?? []).reduce(
        (total, child) => total + countDocuments(child.id, nextVisiting),
        0,
      );
      const total = directCount + childCount;
      counts.set(categoryId, total);
      return total;
    };

    for (const category of categories) {
      countDocuments(category.id);
    }
    return counts;
  }, [categories, childrenMap, documentsByCategory]);

  const currentCategory = selectedCategoryId
    ? categories.find((category) => category.id === selectedCategoryId) ?? null
    : null;
  const currentPath = getCategoryPath(categories, selectedCategoryId);
  const currentFolders = query ? [] : childrenMap.get(selectedCategoryId) ?? [];
  const currentFlows = query ? [] : flowsByCategory.get(selectedCategoryId) ?? [];
  const currentDocuments = query ? [] : documentsByCategory.get(selectedCategoryId) ?? [];
  const isDirectoryEmpty = !query
    && currentFlows.length === 0
    && currentDocuments.length === 0
    && currentFolders.length === 0;
  const visibleItems = useMemo<WikiSelectionItem[]>(
    () => query
      ? searchResults.map((result) => ({
          kind: result.kind,
          id: result.kind === "flow" ? result.flow.id : result.kind === "document" ? result.document.id : result.category.id,
        }))
      : [
          ...currentFlows.map((flow) => ({ kind: "flow" as const, id: flow.id })),
          ...currentDocuments.map((document) => ({ kind: "document" as const, id: document.id })),
          ...currentFolders.map((category) => ({ kind: "category" as const, id: category.id })),
        ],
    [currentDocuments, currentFlows, currentFolders, query, searchResults],
  );
  const selectedKeys = useMemo(() => new Set(selection.map(selectionKey)), [selection]);
  const hasClipboardItems = Boolean(clipboard?.items.length);

  useEffect(() => {
    setContextMenu(null);
    lastSelectedItemRef.current = null;
  }, [query, selectedCategoryId]);

  useEffect(() => {
    const currentCategoryId = selectedCategoryId ?? null;
    const currentHistory = navigationHistoryRef.current;
    if (currentHistory.entries[currentHistory.index] === currentCategoryId) {
      return;
    }

    const nextHistory = { entries: [currentCategoryId], index: 0 };
    navigationHistoryRef.current = nextHistory;
    setNavigationHistory(nextHistory);
  }, [selectedCategoryId, setNavigationHistory]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isAdmin || isEditableTarget(event.target) || event.defaultPrevented) {
        return;
      }

      const hasModifier = event.metaKey || event.ctrlKey;
      if (hasModifier && event.key.toLocaleLowerCase() === "a") {
        event.preventDefault();
        setSelection(visibleItems);
        return;
      }
      if (hasModifier && event.key.toLocaleLowerCase() === "c" && selection.length > 0) {
        event.preventDefault();
        onCopySelection();
        return;
      }
      if (hasModifier && event.key.toLocaleLowerCase() === "x" && selection.length > 0) {
        event.preventDefault();
        onCutSelection();
        return;
      }
      if (hasModifier && event.key.toLocaleLowerCase() === "v" && hasClipboardItems) {
        event.preventDefault();
        onPaste();
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && selection.length > 0) {
        event.preventDefault();
        onDeleteSelection();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    hasClipboardItems,
    isAdmin,
    onCopySelection,
    onCutSelection,
    onDeleteSelection,
    onPaste,
    setSelection,
    selection.length,
    visibleItems,
  ]);

  const navigateToCategory = (categoryId: string | null) => {
    const nextCategoryId = categoryId ?? null;
    if (nextCategoryId === (selectedCategoryId ?? null)) {
      return;
    }

    const currentHistory = navigationHistoryRef.current;
    const nextHistory = {
      entries: [...currentHistory.entries.slice(0, currentHistory.index + 1), nextCategoryId],
      index: currentHistory.index + 1,
    };
    navigationHistoryRef.current = nextHistory;
    setNavigationHistory(nextHistory);
    onSelectCategory(nextCategoryId);
  };

  const handleBack = () => {
    const currentHistory = navigationHistoryRef.current;
    if (currentHistory.index === 0) {
      return;
    }

    const nextHistory = { ...currentHistory, index: currentHistory.index - 1 };
    navigationHistoryRef.current = nextHistory;
    setNavigationHistory(nextHistory);
    onSelectCategory(nextHistory.entries[nextHistory.index] ?? null);
  };

  const handleForward = () => {
    const currentHistory = navigationHistoryRef.current;
    if (currentHistory.index >= currentHistory.entries.length - 1) {
      return;
    }

    const nextHistory = { ...currentHistory, index: currentHistory.index + 1 };
    navigationHistoryRef.current = nextHistory;
    setNavigationHistory(nextHistory);
    onSelectCategory(nextHistory.entries[nextHistory.index] ?? null);
  };

  const handleSelectionToggle = (item: WikiSelectionItem, event: { shiftKey?: boolean }) => {
    const itemIndex = visibleItems.findIndex((visibleItem) => selectionKey(visibleItem) === selectionKey(item));
    const anchorIndex = lastSelectedItemRef.current
      ? visibleItems.findIndex((visibleItem) => selectionKey(visibleItem) === selectionKey(lastSelectedItemRef.current as WikiSelectionItem))
      : -1;

    if (event.shiftKey && itemIndex >= 0 && anchorIndex >= 0) {
      const start = Math.min(itemIndex, anchorIndex);
      const end = Math.max(itemIndex, anchorIndex);
      setSelection(visibleItems.slice(start, end + 1));
    } else if (selectedKeys.has(selectionKey(item))) {
      setSelection(selection.filter((selectedItem) => selectionKey(selectedItem) !== selectionKey(item)));
    } else {
      setSelection([...selection, item]);
    }
    lastSelectedItemRef.current = item;
  };

  const isDirectoryActionTarget = (target: EventTarget | null) =>
    target instanceof Element && Boolean(target.closest("input, a"));

  const handleItemClick = (event: ReactMouseEvent<HTMLElement>, item: WikiSelectionItem) => {
    if (!isAdmin || isDirectoryActionTarget(event.target)) {
      return;
    }

    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      handleSelectionToggle(item, event);
      return;
    }

    setSelection([item]);
    lastSelectedItemRef.current = item;
  };

  const handleFlowDoubleClick = (event: ReactMouseEvent<HTMLElement>, flow: UploadedFlow) => {
    if (isDirectoryActionTarget(event.target)) {
      return;
    }

    event.preventDefault();
    onOpenReader({ kind: "flow", id: flow.id });
  };

  const handleDocumentDoubleClick = (event: ReactMouseEvent<HTMLElement>, document: WikiDocument) => {
    if (isDirectoryActionTarget(event.target)) {
      return;
    }

    event.preventDefault();
    onOpenReader({ kind: "document", id: document.id });
  };

  const handleDirectoryBackgroundClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (selection.length === 0) {
      return;
    }

    const target = event.target;
    if (target instanceof Element && target.closest('[role="listitem"], button, a, input')) {
      return;
    }

    clearSelection();
  };

  const handleContextMenu = (event: ReactMouseEvent, target: DirectoryContextTarget, selectTarget = false) => {
    if (!isAdmin) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (selectTarget && target.kind !== "root") {
      const item = {
        kind: target.kind,
        id: target.value.id,
      } satisfies WikiSelectionItem;
      if (!selectedKeys.has(selectionKey(item))) {
        setSelection([item]);
      }
    }
    const menuWidth = 252;
    const menuHeight = 390;
    setContextMenu({
      target,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)),
    });
  };

  const downloadFlow = (flow: UploadedFlow) => {
    const link = document.createElement("a");
    link.href = apiUrl(`/wiki/flows/${encodeURIComponent(flow.id)}/download`);
    link.download = flow.originalFileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const contextMenuItems = (): WikiAdminContextMenuItem[] => {
    if (!contextMenu) {
      return [];
    }

    const pasteMenuItem = (id: string, destinationCategoryId: string | null): WikiAdminContextMenuItem[] => {
      if (!hasClipboardItems) {
        return [];
      }

      const blockedReason = pasteBlockedReasonForDestination(destinationCategoryId);
      return [{
        id,
        label: "Dán vào thư mục này",
        icon: <Clipboard size={18} weight="duotone" aria-hidden="true" />,
        disabled: Boolean(blockedReason),
        tooltip: blockedReason ?? undefined,
        onSelect: () => onPaste(destinationCategoryId),
      }];
    };

    if (contextMenu.target.kind === "root") {
      return [
        ...pasteMenuItem("paste-root", null),
        {
          id: "upload-root",
          label: "Tải tệp hoặc thư mục vào thư mục gốc",
          icon: <UploadSimple size={18} weight="duotone" aria-hidden="true" />,
          onSelect: () => onAdminCommand({ type: "upload-file", categoryId: null }),
        },
        {
          id: "create-root-category",
          label: "Tạo thư mục gốc",
          icon: <FolderOpen size={18} weight="duotone" aria-hidden="true" />,
          onSelect: () => onAdminCommand({ type: "create-category", parentId: null }),
        },
        {
          id: "copy-selection",
          label: "Sao chép mục đã chọn",
          icon: <CheckSquare size={18} weight="duotone" aria-hidden="true" />,
          disabled: selection.length === 0,
          onSelect: onCopySelection,
        },
        {
          id: "cut-selection",
          label: "Cắt mục đã chọn",
          icon: <Scissors size={18} weight="duotone" aria-hidden="true" />,
          disabled: selection.length === 0,
          onSelect: onCutSelection,
        },
        ...(selection.length > 0 ? [{
          id: "delete-selection",
          label: "Xoá mục đã chọn",
          icon: <Trash size={18} weight="duotone" aria-hidden="true" />,
          onSelect: onDeleteSelection,
        }] : []),
      ];
    }

    if (contextMenu.target.kind === "category") {
      const category = contextMenu.target.value;
      return [
        ...pasteMenuItem("paste-category", category.id),
        {
          id: "copy-category",
          label: selection.length > 1 ? "Sao chép mục đã chọn" : "Sao chép thư mục",
          icon: <CheckSquare size={18} weight="duotone" aria-hidden="true" />,
          disabled: selection.length === 0,
          onSelect: onCopySelection,
        },
        {
          id: "cut-category",
          label: selection.length > 1 ? "Cắt mục đã chọn" : "Cắt thư mục",
          icon: <Scissors size={18} weight="duotone" aria-hidden="true" />,
          disabled: selection.length === 0,
          onSelect: onCutSelection,
        },
        {
          id: "edit-category",
          label: "Chỉnh sửa thư mục",
          icon: <PencilSimple size={18} weight="duotone" aria-hidden="true" />,
          onSelect: () => onAdminCommand({ type: "edit-category", categoryId: category.id }),
        },
        {
          id: "upload-category",
          label: "Tải tệp hoặc thư mục vào đây",
          icon: <UploadSimple size={18} weight="duotone" aria-hidden="true" />,
          onSelect: () => onAdminCommand({ type: "upload-file", categoryId: category.id }),
        },
        {
          id: "create-child-category",
          label: "Tạo thư mục con",
          icon: <FolderOpen size={18} weight="duotone" aria-hidden="true" />,
          onSelect: () => onAdminCommand({ type: "create-category", parentId: category.id }),
        },
        {
          id: "delete-category",
          label: selection.length > 1 ? "Xoá mục đã chọn" : "Xoá thư mục",
          icon: <Trash size={18} weight="duotone" aria-hidden="true" />,
          onSelect: selection.length > 1 ? onDeleteSelection : () => onDeleteCategory(category),
        },
      ];
    }

    if (contextMenu.target.kind === "document") {
      const document = contextMenu.target.value;
      return [
        {
          id: "open-document",
          label: "Mở tệp",
          icon: <Eye size={18} weight="duotone" aria-hidden="true" />,
          onSelect: () => onOpenReader({ kind: "document", id: document.id }),
        },
        {
          id: "edit-document",
          label: "Chỉnh sửa tệp",
          icon: <PencilSimple size={18} weight="duotone" aria-hidden="true" />,
          onSelect: () => onAdminCommand({ type: "edit-document", documentId: document.id }),
        },
        {
          id: "download-document",
          label: "Tải tệp gốc",
          icon: <DownloadSimple size={18} weight="duotone" aria-hidden="true" />,
          onSelect: () => window.open(apiUrl(`/wiki/documents/${encodeURIComponent(document.id)}/download`), "_blank", "noopener,noreferrer"),
        },
        {
          id: "delete-document",
          label: selection.length > 1 ? "Xoá mục đã chọn" : "Xoá tệp",
          icon: <Trash size={18} weight="duotone" aria-hidden="true" />,
          onSelect: selection.length > 1 ? onDeleteSelection : () => onDeleteDocument(document),
        },
      ];
    }

    const flow = contextMenu.target.value;
    return [
      ...pasteMenuItem("paste-flow", flow.categoryId),
      {
        id: "open-flow",
        label: "Mở tệp",
        icon: <Eye size={18} weight="duotone" aria-hidden="true" />,
        onSelect: () => onOpenReader({ kind: "flow", id: flow.id }),
      },
      {
        id: "copy-flow",
        label: selection.length > 1 ? "Sao chép mục đã chọn" : "Sao chép tệp",
        icon: <CheckSquare size={18} weight="duotone" aria-hidden="true" />,
        disabled: selection.length === 0,
        onSelect: onCopySelection,
      },
      {
        id: "cut-flow",
        label: selection.length > 1 ? "Cắt mục đã chọn" : "Cắt tệp",
        icon: <Scissors size={18} weight="duotone" aria-hidden="true" />,
        disabled: selection.length === 0,
        onSelect: onCutSelection,
      },
      {
        id: "edit-flow",
        label: "Chỉnh sửa tệp",
        icon: <PencilSimple size={18} weight="duotone" aria-hidden="true" />,
        onSelect: () => onAdminCommand({ type: "edit-flow", flowId: flow.id }),
      },
      {
        id: "download-flow",
        label: "Tải gói gốc",
        icon: <DownloadSimple size={18} weight="duotone" aria-hidden="true" />,
        onSelect: () => downloadFlow(flow),
      },
      {
        id: "delete-flow",
          label: selection.length > 1 ? "Xoá mục đã chọn" : "Xoá tệp",
        icon: <Trash size={18} weight="duotone" aria-hidden="true" />,
          onSelect: selection.length > 1 ? onDeleteSelection : () => onDeleteFlow(flow),
      },
    ];
  };

  const renderFlowRow = (flow: UploadedFlow, locationLabel?: string, searchMeta?: { snippet?: string; indexStatus?: string }): ReactElement => (
    <div
      className={"wiki-directory-flow-row" + (selectedKeys.has(selectionKey({ kind: "flow", id: flow.id })) ? " is-selected" : "")}
      key={`uploaded-${flow.id}`}
      role="listitem"
      onClick={(event) => handleItemClick(event, { kind: "flow", id: flow.id })}
      onDoubleClick={(event) => handleFlowDoubleClick(event, flow)}
      onContextMenu={(event) => handleContextMenu(event, { kind: "flow", value: flow }, true)}
    >
      {isAdmin ? (
        <input
          className="wiki-directory-checkbox"
          type="checkbox"
          checked={selectedKeys.has(selectionKey({ kind: "flow", id: flow.id }))}
          aria-label={"Chọn tệp " + flow.title}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => handleSelectionToggle({ kind: "flow", id: flow.id }, { shiftKey: (event.nativeEvent as MouseEvent).shiftKey })}
        />
      ) : null}
      <span className="wiki-finder-icon-tile wiki-directory-item-icon wiki-directory-flow-icon" aria-hidden="true">
        <Blueprint size={36} weight="duotone" />
      </span>
      <span className="wiki-directory-flow-copy">
        <strong>{flow.title}</strong>
        {locationLabel ? <small className="wiki-directory-result-location">{locationLabel}</small> : null}
        <small className="wiki-directory-file-type">Archify</small>
        {searchMeta?.indexStatus === "pending" ? <small className="wiki-directory-index-status">Đang lập chỉ mục</small> : null}
        {searchMeta?.indexStatus === "failed" ? <small className="wiki-directory-index-status">Chưa lập chỉ mục đầy đủ</small> : null}
      </span>
    </div>
  );

  const renderDocumentRow = (document: WikiDocument, locationLabel?: string, searchMeta?: { snippet?: string; indexStatus?: string }): ReactElement => (
    <div
      className={"wiki-directory-flow-row wiki-directory-document-row" + (selectedKeys.has(selectionKey({ kind: "document", id: document.id })) ? " is-selected" : "")}
      key={`document-${document.id}`}
      role="listitem"
      onDoubleClick={(event) => handleDocumentDoubleClick(event, document)}
      onClick={(event) => handleItemClick(event, { kind: "document", id: document.id })}
      onContextMenu={(event) => handleContextMenu(event, { kind: "document", value: document }, true)}
    >
      {isAdmin ? (
        <input
          className="wiki-directory-checkbox"
          type="checkbox"
          checked={selectedKeys.has(selectionKey({ kind: "document", id: document.id }))}
          aria-label={"Chọn tệp " + document.title}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => handleSelectionToggle({ kind: "document", id: document.id }, { shiftKey: (event.nativeEvent as MouseEvent).shiftKey })}
        />
      ) : null}
      <span className="wiki-finder-icon-tile wiki-directory-item-icon wiki-directory-document-icon" aria-hidden="true">
        {document.documentType === "pdf" ? (
          <FilePdf size={36} weight="duotone" />
        ) : document.documentType === "image" ? (
          <FileImage size={36} weight="duotone" />
        ) : (
          <FileText size={36} weight="duotone" />
        )}
      </span>
      <span className="wiki-directory-flow-copy">
        <strong title={document.title}>{document.title}</strong>
        {locationLabel ? <small className="wiki-directory-result-location">{locationLabel}</small> : null}
        <small className="wiki-directory-file-type">{document.documentType === "pdf" ? "PDF" : document.documentType === "image" ? "Hình ảnh" : "Markdown"}</small>
        {searchMeta?.indexStatus === "metadata_only" ? <small className="wiki-directory-index-status">Tìm theo metadata PDF</small> : null}
        {searchMeta?.indexStatus === "failed" ? <small className="wiki-directory-index-status">Chưa lập chỉ mục đầy đủ</small> : null}
      </span>
    </div>
  );

  const renderCategoryRow = (category: WikiCategory, locationLabel?: string, searchMeta?: { snippet?: string; indexStatus?: string }): ReactElement => {
    const flowCount = categoryFlowCounts.get(category.id) ?? 0;
    const documentCount = categoryDocumentCounts.get(category.id) ?? 0;
    return (
      <div
        className={"wiki-directory-row wiki-directory-category-row" + (selectedKeys.has(selectionKey({ kind: "category", id: category.id })) ? " is-selected" : "")}
        key={category.id}
        role="listitem"
        onClick={(event) => handleItemClick(event, { kind: "category", id: category.id })}
        onDoubleClick={(event) => {
          if (!isDirectoryActionTarget(event.target)) {
            event.preventDefault();
            navigateToCategory(category.id);
          }
        }}
        onContextMenu={(event) => handleContextMenu(event, { kind: "category", value: category }, true)}
      >
        {isAdmin ? (
          <input
            className="wiki-directory-checkbox"
            type="checkbox"
            checked={selectedKeys.has(selectionKey({ kind: "category", id: category.id }))}
            aria-label={"Chọn thư mục " + category.label}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => handleSelectionToggle({ kind: "category", id: category.id }, { shiftKey: (event.nativeEvent as MouseEvent).shiftKey })}
          />
        ) : null}
        <button
          className="wiki-directory-select"
          type="button"
          aria-label={`Mở thư mục ${category.label}`}
        >
          <span
            className="wiki-finder-icon-tile wiki-directory-item-icon wiki-directory-category-icon"
            aria-hidden="true"
          >
            <FolderOpen size={30} weight="duotone" />
          </span>
        </button>
        <span className="wiki-directory-folder-copy">
          <strong>{category.label}</strong>
          {locationLabel ? <small className="wiki-directory-result-location">{locationLabel}</small> : null}
        </span>
        <span className="wiki-directory-count">{flowCount + documentCount} tệp</span>
      </div>
    );
  };

  const renderSearchResult = (result: WikiSearchResult): ReactElement =>
    result.kind === "flow"
      ? renderFlowRow(result.flow, result.locationLabel, result)
      : result.kind === "document"
        ? renderDocumentRow(result.document, result.locationLabel, result)
        : renderCategoryRow(result.category, result.locationLabel, result);

  return (
    <section
      className={`wiki-directory-tree${isFileDragActive ? " is-file-dragging" : ""}`}
      aria-label="Tệp và thư mục"
      onDragEnter={handleFileDragEnter}
      onDragOver={handleFileDragOver}
      onDragLeave={handleFileDragLeave}
      onDrop={handleFileDrop}
    >
      {isFileDragActive || isFolderScanning ? (
        <div className={`wiki-directory-drop-overlay${isFolderScanning ? " is-scanning" : ""}`} role="status" aria-live="polite">
          <UploadSimple size={32} weight="duotone" aria-hidden="true" />
          <strong>{isFolderScanning ? "Đang đọc thư mục..." : "Thả tệp hoặc thư mục để thêm vào Explorer"}</strong>
          <span>Tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP · Lưu vào {currentCategory?.label ?? LUMIERE_ROOT_CATEGORY_LABEL}</span>
          {isFolderScanning ? <div className="wiki-upload-indeterminate-bar" aria-hidden="true"><span /></div> : null}
        </div>
      ) : null}
      <div
        className="wiki-directory-browser-toolbar"
        onContextMenu={(event) => handleContextMenu(event, currentCategory ? { kind: "category", value: currentCategory } : { kind: "root" })}
      >
        <div className="wiki-directory-toolbar-primary">
          <label className="wiki-search-field wiki-directory-search-field">
            <MagnifyingGlass size={20} weight="duotone" aria-hidden="true" />
            <span className="sr-only">Tìm theo tên tệp</span>
            <input value={queryInput} onChange={(event) => onQueryChange(event.target.value)} placeholder="Tìm theo tên tệp..." type="search" />
            {queryInput ? (
              <button className="wiki-search-clear" type="button" onClick={() => onQueryChange("")} aria-label="Xoá tìm kiếm">
                <X size={17} weight="bold" aria-hidden="true" />
              </button>
            ) : null}
          </label>
          <span id="directory-title" className="wiki-directory-summary">{directorySummary}</span>
          {isAdmin ? (
            <div className="wiki-directory-toolbar-actions" aria-label="Thao tác Explorer">
            <button
              className="wiki-secondary-button wiki-directory-toolbar-action"
              type="button"
              aria-label="Tạo mới"
              title={`Tạo thư mục trong ${currentCategory?.label ?? LUMIERE_ROOT_CATEGORY_LABEL}`}
              onClick={() => onAdminCommand({ type: "create-category", parentId: selectedCategoryId })}
            >
              <Plus size={18} weight="bold" aria-hidden="true" />
              <span>Tạo mới</span>
            </button>
            <button
              className="wiki-primary-button wiki-directory-toolbar-action"
              type="button"
              aria-label="Tải lên"
              title={`Tải tệp hoặc thư mục vào ${currentCategory?.label ?? LUMIERE_ROOT_CATEGORY_LABEL}`}
              onClick={() => onAdminCommand({ type: "upload-file", categoryId: selectedCategoryId })}
            >
              <UploadSimple size={18} weight="duotone" aria-hidden="true" />
              <span>Tải lên</span>
            </button>
            </div>
          ) : null}
        </div>
        <div className="wiki-directory-toolbar-navigation">
          <div className="wiki-directory-history" aria-label="Lịch sử điều hướng thư mục">
            <button className="wiki-directory-back" type="button" onClick={handleBack} disabled={navigationHistory.index === 0} aria-label="Quay lại thư mục trước" title="Quay lại">
              <ArrowLeft size={19} weight="bold" aria-hidden="true" />
              <span>Quay lại</span>
            </button>
            <button className="wiki-directory-forward" type="button" onClick={handleForward} disabled={navigationHistory.index >= navigationHistory.entries.length - 1} aria-label="Tiến tới thư mục sau" title="Tiến tới">
              <span>Tiến tới</span>
              <ArrowRight size={19} weight="bold" aria-hidden="true" />
            </button>
          </div>
          <nav className="wiki-directory-breadcrumb" aria-label="Đường dẫn thư mục">
            <button
              className={!currentCategory ? "is-current" : ""}
              type="button"
              onClick={() => navigateToCategory(null)}
              aria-current={!currentCategory ? "page" : undefined}
            >
              <FolderOpen className="wiki-directory-navigation-icon" size={18} weight="duotone" aria-hidden="true" />
              <span>{LUMIERE_ROOT_CATEGORY_LABEL}</span>
            </button>
            {currentPath.map((category, index) => {
              const isCurrent = index === currentPath.length - 1;
              return (
                <span className="wiki-directory-breadcrumb-segment" key={category.id}>
                  <CaretRight size={15} weight="bold" aria-hidden="true" />
                  <button
                    className={isCurrent ? "is-current" : ""}
                    type="button"
                    onClick={() => navigateToCategory(category.id)}
                    aria-current={isCurrent ? "page" : undefined}
                  >
                    <FolderOpen className="wiki-directory-navigation-icon" size={18} weight="duotone" aria-hidden="true" />
                    <span>{category.label}</span>
                  </button>
                </span>
              );
            })}
          </nav>
          {isAdmin && selection.length > 0 ? (
            <span className="wiki-directory-selection-summary" role="status">
              {selection.length} mục đã chọn
            </span>
          ) : null}
        </div>
      </div>

      <div
        className={`wiki-directory-items${isDirectoryEmpty ? " is-empty" : ""}`}
        role="list"
        aria-label={currentCategory?.label ?? LUMIERE_ROOT_CATEGORY_LABEL}
        onClick={handleDirectoryBackgroundClick}
        onContextMenu={(event) =>
          handleContextMenu(
            event,
            currentCategory ? { kind: "category", value: currentCategory } : { kind: "root" },
          )
        }
      >
        {query
          ? (!searchLoading && !searchError ? searchResults.map((result) => renderSearchResult(result)) : null)
          : currentFlows.map((flow) => renderFlowRow(flow))}

        {!query ? currentDocuments.map((document) => renderDocumentRow(document)) : null}

        {!query ? currentFolders.map((category) => renderCategoryRow(category)) : null}

        {query && searchLoading ? (
          <div className="wiki-directory-search-state" role="status" aria-live="polite">
            <span className="wiki-search-spinner" aria-hidden="true" />
            <strong>Đang tìm trong kho kiến thức…</strong>
            <span>Đang đọc chỉ mục nội dung và vị trí thư mục.</span>
          </div>
        ) : null}

        {query && searchError ? (
          <div className="wiki-directory-search-state is-error" role="alert">
            <strong>Không thể tìm kiếm lúc này.</strong>
            <span>{searchError}</span>
          </div>
        ) : null}

        {query && !searchLoading && !searchError && searchResults.length === 0 ? (
          <div className="wiki-directory-empty">
            {query ? <BookOpenText size={25} weight="duotone" aria-hidden="true" /> : <FolderOpen size={25} weight="duotone" aria-hidden="true" />}
            <strong>{query ? "Không tìm thấy nội dung" : "Thư mục trống"}</strong>
            <span>{query ? "Thử từ khoá khác để tìm thư mục hoặc tệp." : "Thư mục con và tệp mới sẽ xuất hiện tại đây."}</span>
          </div>
        ) : null}
        {query && !searchLoading && !searchError && searchHasMore ? (
          <button className="wiki-directory-load-more" type="button" onClick={onSearchPageNext}>
            Tải thêm kết quả
          </button>
        ) : null}
        {isDirectoryEmpty ? (
          <div className="wiki-directory-empty wiki-directory-empty-overlay" role="status">
            <FolderOpen size={25} weight="duotone" aria-hidden="true" />
            <strong>Thư mục trống</strong>
            <span>Thư mục con và tệp mới sẽ xuất hiện tại đây.</span>
          </div>
        ) : null}
      </div>

      {contextMenu ? (
        <WikiAdminContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenuItems()}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </section>
  );
}
