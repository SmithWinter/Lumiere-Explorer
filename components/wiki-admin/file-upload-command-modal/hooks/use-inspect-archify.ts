import { useCallback, useEffect } from "react";

import { archifyUploadErrorMessage, ARCHIFY_ZIP_ONLY_MESSAGE } from "@/lib/wiki-errors";
import { classifyWikiUpload, flowUploadValidationMessage } from "@/lib/wiki-validation";
import type { UploadState } from "./use-upload-state";

/** Asks the server to inspect an Archify package and shows the result in the preview. */
export function useInspectArchify(upload: UploadState) {
  const { file, setInspection, setPreviewFile, setPreviewOpen, setPreviewLoading, inspectionRequestRef, initialFile, onInspect } = upload;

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
      const result = await onInspect(nextFile);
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
      if (requestId === inspectionRequestRef.current) {
        setInspection({ status: "invalid", message: archifyUploadErrorMessage(error, "Không thể kiểm tra gói .archify.") });
      }
      return false;
    } finally {
      if (requestId === inspectionRequestRef.current) {
        setPreviewLoading(false);
      }
    }
  }, [onInspect]);

  useEffect(() => {
    if (initialFile && classifyWikiUpload(initialFile) === "archify") {
      void inspectArchify(initialFile, false);
    }
  }, [initialFile, inspectArchify]);

  return { inspectArchify };
}
