import { useEffect } from "react";

import { isUnauthorizedError } from "@/lib/wiki-api";
import { operationBusyMessage } from "@/lib/wiki-operation-busy";
import { showWikiToast } from "@/lib/wiki-notifications";
import { uploadConflictsFromError } from "@/lib/wiki-upload-conflicts";
import { runFolderUploadJob } from "@/lib/wiki-folder-upload";
import type { UploadState } from "./use-upload-state";
import { uploadConflictDetails } from "../lib/upload-conflict-details";

/** Uploads a dropped folder as one job, with overwrite confirmation on name conflicts. */
export function useBatchUpload(upload: UploadState) {
  const { manifest, isBatchUploading, setIsBatchUploading, setBatchProgress, setActiveBytes, setBatchError, setBatchTransfer, setOverwriteRequest, uploadControllerRef, categoryId, eligibleCount, onFolderCompleted, onUnauthorized, discardUpload } = upload;

  // Closing the dialog stops a running batch instead of leaving it to upload in the background.
  useEffect(() => () => uploadControllerRef.current?.abort(), [uploadControllerRef]);

  const startBatchUpload = async (overwrite = false) => {
    if (!manifest || isBatchUploading) {
      return;
    }
    const eligibleCount = manifest.entries.filter((entry) => entry.status === "eligible").length;
    if (eligibleCount === 0) {
      return;
    }
    // A file sent only for its preview is not part of the batch.
    discardUpload();
    const controller = new AbortController();
    uploadControllerRef.current = controller;
    setIsBatchUploading(true);
    setBatchError(null);
    try {
      const finalProgress = await runFolderUploadJob(manifest, categoryId, {
        signal: controller.signal,
        onProgress: (nextProgress) => {
          setBatchProgress(nextProgress);
          setActiveBytes((current) => {
            const next = { ...current };
            for (const item of nextProgress.items) {
              // A file's server status stays "queued" while it transfers, so only finished items drop their live bytes.
              if (item.status === "stored" || item.status === "failed" || item.status === "skipped") {
                delete next[item.itemId];
              }
            }
            return next;
          });
        },
        onItemProgress: (item, progress) => {
          setActiveBytes((current) => ({ ...current, [item.itemId]: progress.loadedBytes }));
          setBatchTransfer({ fileName: item.relativePath, progress });
        },
        onWaiting: (delayMs) => showWikiToast(operationBusyMessage(delayMs), "info"),
      }, overwrite);
      setBatchProgress(finalProgress);
      onFolderCompleted(finalProgress);
    } catch (error) {
      if (controller.signal.aborted) {
        setBatchError("Đã huỷ tải lên. Các tệp chưa lưu vẫn nằm trong hàng đợi.");
      } else {
        const conflicts = uploadConflictsFromError(error);
        if (conflicts.length > 0) {
          setOverwriteRequest({
            title: "Ghi đè tệp trùng tên?",
            message: "Các tệp dưới đây đã tồn tại ở đúng thư mục đích. Nếu tiếp tục, nội dung hiện tại sẽ được thay thế và phiên bản cũ vẫn được giữ trong lịch sử.",
            details: uploadConflictDetails(conflicts),
            confirmLabel: "Ghi đè tệp",
            tone: "warning",
            onConfirm: () => startBatchUpload(true),
          });
        } else if (isUnauthorizedError(error)) {
          onUnauthorized("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
          setBatchError("Không thể hoàn tất tải thư mục lên. Hãy thử lại các tệp chưa lưu.");
        }
      }
    } finally {
      uploadControllerRef.current = null;
      setBatchTransfer(null);
      setIsBatchUploading(false);
    }
  };

  return { startBatchUpload };
}
