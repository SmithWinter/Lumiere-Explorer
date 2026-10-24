"use client";

import { useEffect } from "react";
import { UploadSimple } from "@phosphor-icons/react";

import { normalizeWikiSearchQuery } from "@/lib/wiki-search";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";
import { WikiAdminContextMenu } from "@/components/wiki-workspace/admin-context-menu";
import { buildContextMenuItems } from "./lib/context-menu-items";
import { useDirectoryContextMenu } from "./hooks/use-directory-context-menu";
import { useDirectoryIndex } from "./hooks/use-directory-index";
import { useDirectorySelection } from "./hooks/use-directory-selection";
import { useDirectoryShortcuts } from "./hooks/use-directory-shortcuts";
import { useDirectoryView } from "./hooks/use-directory-view";
import { useFileDrop } from "./hooks/use-file-drop";
import { useNavigationHistory } from "./hooks/use-navigation-history";
import { DirectoryItems } from "./parts/directory-items";
import { DirectoryToolbar } from "./parts/directory-toolbar";
import type { DirectoryRowHandlers, WikiFlowDirectoryProps } from "./types";
import { LUMIERE_ROOT_CATEGORY_LABEL } from "@/lib/wiki-formatters";
import type { WikiCategory } from "@/lib/wiki-types";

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
  const query = normalizeWikiSearchQuery(queryInput);
  const selectedCategoryId = useWikiWorkspaceStore((state) => state.selectedCategoryId);
  const selection = useWikiWorkspaceStore((state) => state.selection);
  const clipboard = useWikiWorkspaceStore((state) => state.clipboard);
  const setSelection = useWikiWorkspaceStore((state) => state.setSelection);
  const clearSelection = useWikiWorkspaceStore((state) => state.clearSelection);
  const navigationHistory = useWikiWorkspaceStore((state) => state.navigationHistory);
  const setNavigationHistory = useWikiWorkspaceStore((state) => state.setNavigationHistory);

  const fileDrop = useFileDrop({ isAdmin, selectedCategoryId, onFilesDrop, onFolderDrop });
  const { childrenMap, flowsByCategory, documentsByCategory, categoryFlowCounts, categoryDocumentCounts } =
    useDirectoryIndex(categories, uploadedFlows, documents);
  const { currentCategory, currentPath, currentFolders, currentFlows, currentDocuments, isDirectoryEmpty, visibleItems } =
    useDirectoryView({ categories, selectedCategoryId, query, searchResults, childrenMap, flowsByCategory, documentsByCategory });
  const hasClipboardItems = Boolean(clipboard?.items.length);
  const { navigateToCategory, handleBack, handleForward } = useNavigationHistory({
    selectedCategoryId,
    navigationHistory,
    setNavigationHistory,
    onSelectCategory,
  });
  const {
    lastSelectedItemRef,
    selectedKeys,
    handleSelectionToggle,
    isDirectoryActionTarget,
    handleItemClick,
    handleFlowDoubleClick,
    handleDocumentDoubleClick,
    handleDirectoryBackgroundClick,
  } = useDirectorySelection({ isAdmin, visibleItems, selection, setSelection, clearSelection, onOpenReader });
  const { contextMenu, setContextMenu, handleContextMenu } = useDirectoryContextMenu({ isAdmin, selectedKeys, setSelection });

  useEffect(() => {
    setContextMenu(null);
    lastSelectedItemRef.current = null;
  }, [lastSelectedItemRef, query, selectedCategoryId, setContextMenu]);

  useDirectoryShortcuts({
    isAdmin,
    selection,
    visibleItems,
    hasClipboardItems,
    setSelection,
    onCopySelection,
    onCutSelection,
    onPaste,
    onDeleteSelection,
  });

  const row: DirectoryRowHandlers = {
    isAdmin,
    selectedKeys,
    onItemClick: handleItemClick,
    onSelectionToggle: handleSelectionToggle,
    onContextMenu: handleContextMenu,
    onFlowDoubleClick: handleFlowDoubleClick,
    onDocumentDoubleClick: handleDocumentDoubleClick,
    onCategoryDoubleClick: (event, category) => {
      if (!isDirectoryActionTarget(event.target)) {
        event.preventDefault();
        navigateToCategory(category.id);
      }
    },
  };
  const currentTarget = currentCategory ? { kind: "category" as const, value: currentCategory } : { kind: "root" as const };

  return (
    <section
      className={`wiki-directory-tree${fileDrop.isFileDragActive ? " is-file-dragging" : ""}`}
      aria-label="Tệp và thư mục"
      onDragEnter={fileDrop.handleFileDragEnter}
      onDragOver={fileDrop.handleFileDragOver}
      onDragLeave={fileDrop.handleFileDragLeave}
      onDrop={fileDrop.handleFileDrop}
    >
      {fileDrop.isFileDragActive || fileDrop.isFolderScanning ? (
        <DropOverlay isFolderScanning={fileDrop.isFolderScanning} currentCategory={currentCategory} />
      ) : null}
      <DirectoryToolbar
        queryInput={queryInput}
        onQueryChange={onQueryChange}
        directorySummary={directorySummary}
        isAdmin={isAdmin}
        currentCategory={currentCategory}
        currentPath={currentPath}
        selectedCategoryId={selectedCategoryId}
        selection={selection}
        navigationHistory={navigationHistory}
        navigateToCategory={navigateToCategory}
        onBack={handleBack}
        onForward={handleForward}
        onAdminCommand={onAdminCommand}
        onContextMenu={(event) => handleContextMenu(event, currentTarget)}
      />

      <DirectoryItems
        query={query}
        currentCategory={currentCategory}
        isDirectoryEmpty={isDirectoryEmpty}
        currentFlows={currentFlows}
        currentDocuments={currentDocuments}
        currentFolders={currentFolders}
        searchResults={searchResults}
        searchLoading={searchLoading}
        searchError={searchError}
        searchHasMore={searchHasMore}
        onSearchPageNext={onSearchPageNext}
        categoryFlowCounts={categoryFlowCounts}
        categoryDocumentCounts={categoryDocumentCounts}
        row={row}
        onBackgroundClick={handleDirectoryBackgroundClick}
        onContextMenu={(event) => handleContextMenu(event, currentTarget)}
      />

      {contextMenu ? (
        <WikiAdminContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={buildContextMenuItems({
            target: contextMenu.target,
            selection,
            hasClipboardItems,
            pasteBlockedReasonForDestination,
            onPaste,
            onAdminCommand,
            onCopySelection,
            onCutSelection,
            onDeleteSelection,
            onDeleteCategory,
            onDeleteFlow,
            onDeleteDocument,
            onOpenReader,
          })}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </section>
  );
}

type DropOverlayProps = {
  isFolderScanning: boolean;
  currentCategory: WikiCategory | null;
};

function DropOverlay({ isFolderScanning, currentCategory }: DropOverlayProps) {
  return (
      <div className={`wiki-directory-drop-overlay${isFolderScanning ? " is-scanning" : ""}`} role="status" aria-live="polite">
        <UploadSimple size={32} weight="duotone" aria-hidden="true" />
        <strong>{isFolderScanning ? "Đang đọc thư mục..." : "Thả tệp hoặc thư mục để thêm vào Explorer"}</strong>
        <span>Tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP · Lưu vào {currentCategory?.label ?? LUMIERE_ROOT_CATEGORY_LABEL}</span>
        {isFolderScanning ? <div className="wiki-upload-indeterminate-bar" aria-hidden="true"><span /></div> : null}
      </div>
  );
}
