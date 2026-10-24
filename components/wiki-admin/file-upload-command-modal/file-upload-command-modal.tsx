"use client";

import { Eye, FolderOpen, UploadSimple } from "@phosphor-icons/react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { WikiConfirmModal } from "@/components/wiki-confirm-modal";
import { useBatchUpload } from "./hooks/use-batch-upload";
import { useFileSelection } from "./hooks/use-file-selection";
import { useInspectArchify } from "./hooks/use-inspect-archify";
import { usePreviewSources } from "./hooks/use-preview-sources";
import { useSelectionReset } from "./hooks/use-selection-reset";
import { useSingleUpload } from "./hooks/use-single-upload";
import { useSyncInitialSelection } from "./hooks/use-sync-initial-selection";
import { useUploadState } from "./hooks/use-upload-state";
import { DropzonePanel } from "./parts/dropzone-panel";
import { QueuePanel } from "./parts/queue-panel";
import { UploadFooter } from "./parts/upload-footer";
import { UploadPreview } from "./parts/upload-preview";
import type { FileUploadCommandModalProps, UploadHandlers } from "./types";

export function FileUploadCommandModal(props: FileUploadCommandModalProps) {
  const upload = useUploadState(props);
  const { destinationLabel, onClose, isBatch, previewOpen, busy, overwriteRequest, setOverwriteRequest } = upload;

  useSyncInitialSelection(upload);
  usePreviewSources(upload);
  const { inspectArchify } = useInspectArchify(upload);
  const { chooseFiles, handleDrop, handlePreview } = useFileSelection(upload, inspectArchify);
  const { startBatchUpload } = useBatchUpload(upload);
  const { submitSingle } = useSingleUpload(upload, inspectArchify);
  const { clearSingleFile, resetSelection, cancelTransfer } = useSelectionReset(upload);
  const handlers: UploadHandlers = {
    chooseFiles,
    handleDrop,
    handlePreview,
    startBatchUpload,
    submitSingle,
    clearSingleFile,
    resetSelection,
    cancelTransfer,
  };

  return (
    <>
      <AdminCommandModal
        eyebrow={previewOpen ? "Tệp · Xem trước" : isBatch ? "Tệp và thư mục · Tải lên" : "Tệp · Tải lên"}
        title={previewOpen ? "Xem trước tệp" : isBatch ? "Tải tệp và thư mục lên" : "Tải tệp lên"}
        icon={previewOpen ? <Eye size={22} weight="duotone" /> : <UploadSimple size={22} weight="duotone" />}
        busy={busy}
        onClose={onClose}
        closeLabel="Đóng tải tệp lên"
        className="wiki-unified-upload-modal wiki-unified-upload-redesign"
      >
        {previewOpen ? <UploadPreview upload={upload} handlers={handlers} /> : (
          <div className="wiki-upload-shell" aria-live="polite" aria-busy={busy}>
            <div className="wiki-upload-context-bar" aria-label="Thư mục đích">
              <div className="wiki-upload-context-main">
                <span>Thư mục đích</span>
                <strong><FolderOpen size={20} weight="duotone" aria-hidden="true" />{destinationLabel}</strong>
              </div>
              <span className="wiki-upload-context-note">Vị trí cố định theo thư mục đang mở</span>
            </div>

            <div className="wiki-upload-workspace">
              <DropzonePanel upload={upload} handlers={handlers} />
              <QueuePanel upload={upload} handlers={handlers} />
            </div>

            <UploadFooter upload={upload} handlers={handlers} />
          </div>
        )}
      </AdminCommandModal>
      <WikiConfirmModal request={overwriteRequest} onCancel={() => setOverwriteRequest(null)} />
    </>
  );
}
