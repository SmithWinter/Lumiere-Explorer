import type { FormEvent } from "react";

import { uploadConflictsFromError } from "@/lib/wiki-upload-conflicts";
import type { UploadState } from "./use-upload-state";
import type { UnifiedUploadDetails, UnifiedUploadResult } from "../types";
import { titleFromFile } from "../lib/title-from-file";
import { uploadConflictDetails } from "../lib/upload-conflict-details";

/** Uploads one file after validation, asking before it overwrites a file with the same name. */
export function useSingleUpload(upload: UploadState, inspectArchify: (file: File, openPreview: boolean) => Promise<boolean>) {
  const { file, inspection, previewLoading, setBatchError, setOverwriteRequest, categoryId, selectedKind, selectedFileError, workspaceBusy, onClose, onSubmit } = upload;

  const submitSingle = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!file || selectedFileError || workspaceBusy || previewLoading) {
      return;
    }
    if (selectedKind === "archify" && inspection?.status !== "valid") {
      await inspectArchify(file, true);
      return;
    }
    const details = {
      title: titleFromFile(file),
      categoryId,
      file,
    } satisfies UnifiedUploadDetails;
    let result: UnifiedUploadResult | null = null;
    try {
      result = await onSubmit(details);
    } catch (error) {
      const conflicts = uploadConflictsFromError(error);
      if (conflicts.length === 0) {
        setBatchError("Không thể lưu tệp. Hãy thử lại.");
        return;
      }
      setOverwriteRequest({
        title: "Ghi đè tệp trùng tên?",
        message: "Tệp này đã tồn tại ở đúng thư mục đích. Nếu tiếp tục, nội dung hiện tại sẽ được thay thế và phiên bản cũ vẫn được giữ trong lịch sử.",
        details: uploadConflictDetails(conflicts),
        confirmLabel: "Ghi đè tệp",
        tone: "warning",
        onConfirm: async () => {
          const overwritten = await onSubmit(details, true);
          if (overwritten) {
            setOverwriteRequest(null);
            onClose();
          }
        },
      });
      return;
    }
    if (result) {
      onClose();
    }
  };

  return { submitSingle };
}
