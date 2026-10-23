"use client";

import { SpinnerGap, Trash } from "@phosphor-icons/react";
import { useState } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { WikiConfirmModal, type WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { WikiAdminContextMenu } from "@/components/wiki-workspace/admin-context-menu";
import { useTrashView } from "./hooks/use-trash-view";
import { buildTrashContextMenuItems } from "./lib/build-trash-context-menu-items";
import { TrashGrid } from "./parts/trash-grid";
import { TrashToolbar } from "./parts/trash-toolbar";
import type { TrashModalProps } from "./types";

export function TrashModal({ onClose, onChanged, onUnauthorized, page = false }: TrashModalProps) {
  const [confirmRequest, setConfirmRequest] = useState<WikiConfirmRequest | null>(null);
  const view = useTrashView({ onChanged, onUnauthorized, setConfirmRequest });
  const { contextMenu, setContextMenu, busy, busyKey, loading, rows } = view;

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
        <TrashToolbar view={view} />
        {loading ? <div className="wiki-trash-empty"><SpinnerGap className="wiki-spin" size={28} /><span>Đang tải Thùng rác…</span></div> : null}
        {!loading && rows.length === 0 ? <div className="wiki-trash-empty"><Trash size={34} weight="duotone" /><strong>Thùng rác đang trống</strong><span>Các tệp và thư mục bị xoá sẽ xuất hiện ở đây.</span></div> : null}
        {!loading && rows.length > 0 ? <TrashGrid view={view} /> : null}
      </AdminCommandModal>
      <WikiConfirmModal request={confirmRequest} onCancel={() => setConfirmRequest(null)} />
      {contextMenu ? (
        <WikiAdminContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={buildTrashContextMenuItems({ ...view })}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </>
  );
}
