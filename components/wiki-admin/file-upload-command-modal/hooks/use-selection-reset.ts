

import type { UploadState } from "./use-upload-state";

/** Removes the chosen file, or everything chosen so far. */
export function useSelectionReset(upload: UploadState) {
  const { setFile, setManifest, setInspection, setPreviewFile, setPreviewOpen, setBatchProgress, setActiveBytes, setBatchError, setOverwriteRequest, fileInputRef, folderInputRef, inspectionRequestRef } = upload;

  const clearSingleFile = () => {
    inspectionRequestRef.current += 1;
    setFile(null);
    setInspection(null);
    setPreviewFile(null);
    setPreviewOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const resetSelection = () => {
    inspectionRequestRef.current += 1;
    setFile(null);
    setManifest(null);
    setInspection(null);
    setPreviewFile(null);
    setPreviewOpen(false);
    setBatchProgress(null);
    setBatchError(null);
    setActiveBytes({});
    setOverwriteRequest(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    if (folderInputRef.current) {
      folderInputRef.current.value = "";
    }
  };

  return { clearSingleFile, resetSelection };
}
