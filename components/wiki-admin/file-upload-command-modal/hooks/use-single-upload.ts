import type { FormEvent } from "react";

import { wikiErrorMessage } from "@/lib/wiki-errors";
import { uploadConflictsFromError } from "@/lib/wiki-upload-conflicts";
import { isUploadCancelled } from "@/lib/wiki-upload";
import type { UploadState } from "./use-upload-state";
import type { UnifiedUploadDetails, UnifiedUploadResult } from "../types";
import { titleFromFile } from "../lib/title-from-file";
import { uploadConflictDetails } from "../lib/upload-conflict-details";

/** Uploads one file after validation, asking before it overwrites a file with the same name. */
export function useSingleUpload(upload: UploadState, inspectArchify: (file: File, openPreview: boolean) => Promise<boolean>) {
  const { file, inspection, previewLoading, transfer, setBatchError, setOverwriteRequest, categoryId, selectedKind, selectedFileError, workspaceBusy, onClose, onSubmit, ensureUploaded, markUploadStale, markUploadConsumed } = upload;

  const submitSingle = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!file || selectedFileError || workspaceBusy || previewLoading || transfer) {
      return;
    }
    if (selectedKind === "archify" && inspection?.status !== "valid") {
      await inspectArchify(file, true);
      return;
    }
    // The file goes to the server once: an Archify package was already sent for its preview and is reused here.
    let uploadId: string;
    try {
      uploadId = await ensureUploaded(file, selectedKind === "archify" ? "archify" : "document");
    } catch (error) {
      if (!isUploadCancelled(error)) {
        setBatchError(wikiErrorMessage(error, "Không thể tải tệp lên. Hãy thử lại."));
      }
      return;
    }
    const details = {
      title: titleFromFile(file),
      categoryId,
      file,
      uploadId,
    } satisfies UnifiedUploadDetails;
    let result: UnifiedUploadResult | null = null;
    try {
      result = await onSubmit(details);
    } catch (error) {
      const conflicts = uploadConflictsFromError(error);
      if (conflicts.length === 0) {
        markUploadStale();
        setBatchError("Không thể lưu tệp. Hãy thử lại.");
        return;
      }
      // The upload stays on the server while the user decides; the overwrite reuses it.
      setOverwriteRequest({
        title: "Ghi đè tệp trùng tên?",
        message: "Tệp này đã tồn tại ở đúng thư mục đích. Nếu tiếp tục, nội dung hiện tại sẽ được thay thế và phiên bản cũ vẫn được giữ trong lịch sử.",
        details: uploadConflictDetails(conflicts),
        confirmLabel: "Ghi đè tệp",
        tone: "warning",
        onConfirm: async () => {
          const overwritten = await onSubmit(details, true);
          if (overwritten) {
            markUploadConsumed();
            setOverwriteRequest(null);
            onClose();
          } else {
            markUploadStale();
          }
        },
      });
      return;
    }
    if (result) {
      markUploadConsumed();
      onClose();
    } else {
      markUploadStale();
    }
  };

  return { submitSingle };
}
