import { useCallback, useEffect, useEffectEvent } from "react";

import { archifyUploadErrorMessage, ARCHIFY_ZIP_ONLY_MESSAGE } from "@/lib/wiki-errors";
import { isInvalidUploadFileError, isUploadCancelled } from "@/lib/wiki-upload";
import { classifyWikiUpload, flowUploadValidationMessage } from "@/lib/wiki-validation";
import type { UploadState } from "./use-upload-state";

/** Asks the server to inspect an Archify package and shows the result in the preview. */
export function useInspectArchify(upload: UploadState) {
  const { setInspection, setPreviewFile, setPreviewOpen, setPreviewLoading, inspectionRequestRef, initialFile, onInspect, ensureUploaded, markUploadStale, markUploadRejected } = upload;

  const inspectArchify = useCallback(async (nextFile: File, openPreview: boolean) => {
    const requestId = ++inspectionRequestRef.current;
    setPreviewFile({ file: nextFile, label: nextFile.name });
    setInspection(null);
    setPreviewOpen(openPreview);
    const fileError = flowUploadValidationMessage(nextFile);
    if (fileError) {
      setInspection({ status: "invalid", message: fileError });
      return false;
    }
    setPreviewLoading(true);
    try {
      const uploadId = await ensureUploaded(nextFile, "archify");
      if (requestId !== inspectionRequestRef.current) {
        return false;
      }
      const result = await onInspect(uploadId);
      if (requestId !== inspectionRequestRef.current) {
        return false;
      }
      if (!result) {
        setInspection({ status: "invalid", message: ARCHIFY_ZIP_ONLY_MESSAGE });
        return false;
      }
      setInspection({ status: "valid", result });
      return true;
    } catch (error) {
      if (isUploadCancelled(error)) {
        return false;
      }
      if (isInvalidUploadFileError(error)) {
        markUploadRejected();
      } else {
        markUploadStale();
      }
      if (requestId === inspectionRequestRef.current) {
        setInspection({ status: "invalid", message: archifyUploadErrorMessage(error, "Không thể kiểm tra gói .archify.") });
      }
      return false;
    } finally {
      if (requestId === inspectionRequestRef.current) {
        setPreviewLoading(false);
      }
    }
  }, [onInspect, ensureUploaded, markUploadStale, markUploadRejected, inspectionRequestRef, setInspection, setPreviewFile, setPreviewLoading, setPreviewOpen]);

  // The callbacks are recreated on every render of the parent; only a new dropped file may start an inspection.
  const inspectInitialFile = useEffectEvent((nextFile: File) => {
    void inspectArchify(nextFile, false);
  });

  useEffect(() => {
    if (initialFile && classifyWikiUpload(initialFile) === "archify") {
      inspectInitialFile(initialFile);
    }
  }, [initialFile]);

  return { inspectArchify };
}
