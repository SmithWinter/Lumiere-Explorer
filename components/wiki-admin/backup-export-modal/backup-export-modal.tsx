"use client";

import { FolderOpen } from "@phosphor-icons/react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { useBackupExportForm } from "./hooks/use-backup-export-form";
import { BackupContentsStep } from "./parts/backup-contents-step";
import { BackupDetailsStep } from "./parts/backup-details-step";
import type { BackupExportModalProps } from "./types";

export function BackupExportModal({ data, workspaceBusy, onClose, onExport, page = false }: BackupExportModalProps) {
  const form = useBackupExportForm({ data, onClose, onExport });

  return (
    <AdminCommandModal
      eyebrow="Tệp · Dữ liệu"
      title={form.step === "contents" ? "Nội dung bản sao lưu" : "Đặt tên và bảo vệ"}
      icon={<FolderOpen size={22} weight="duotone" />}
      busy={workspaceBusy}
      onClose={onClose}
      closeLabel="Đóng sao lưu"
      className="wiki-admin-backup-command-modal wiki-admin-workspace-backup-modal"
      page={page}
    >
      {form.step === "contents" ? (
        <BackupContentsStep form={form} data={data} workspaceBusy={workspaceBusy} onClose={onClose} />
      ) : (
        <BackupDetailsStep form={form} data={data} workspaceBusy={workspaceBusy} onClose={onClose} />
      )}
    </AdminCommandModal>
  );
}
