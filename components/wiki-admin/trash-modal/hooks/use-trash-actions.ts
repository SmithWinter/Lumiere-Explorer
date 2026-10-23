import { useState, type Dispatch, type SetStateAction } from "react";

import { apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import type { WikiTrashData } from "@/lib/wiki-types";
import type { WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import type { TrashRow } from "../types";

type UseTrashActionsOptions = {
  rows: TrashRow[];
  selectedTrashNodes: TrashRow[];
  loadTrash: () => Promise<WikiTrashData | null>;
  setSelectedTrashKeys: Dispatch<SetStateAction<Set<string>>>;
  setConfirmRequest: Dispatch<SetStateAction<WikiConfirmRequest | null>>;
  onChanged: (data: WikiTrashData) => void;
  onUnauthorized: (message: string) => void;
};

/** Restoring, permanently deleting and emptying, with the confirmation prompts. */
export function useTrashActions({
  rows,
  selectedTrashNodes,
  loadTrash,
  setSelectedTrashKeys,
  setConfirmRequest,
  onChanged,
  onUnauthorized,
}: UseTrashActionsOptions) {
  const [busyKey, setBusyKey] = useState<string | null>(null);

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

  return { busyKey, requestPurge, requestRestoreSelection, requestPurgeSelection, requestEmpty };
}
