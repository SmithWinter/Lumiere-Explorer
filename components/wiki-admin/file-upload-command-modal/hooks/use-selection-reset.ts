

import type { UploadState } from "./use-upload-state";

/** Removes the chosen file, or everything chosen so far. */
export function useSelectionReset(upload: UploadState) {
  const { setFile, setManifest, setInspection, setPreviewFile, setPreviewOpen, setBatchProgress, setActiveBytes, setBatchError, setOverwriteRequest, fileInputRef, folderInputRef, inspectionRequestRef, isBatchUploading, uploadControllerRef, setPreviewLoading, discardUpload } = upload;

  const clearSingleFile = () => {
    inspectionRequestRef.current += 1;
    discardUpload();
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
    discardUpload();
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

  const cancelTransfer = () => {
    if (isBatchUploading) {
      uploadControllerRef.current?.abort();
      return;
    }
    clearSingleFile();
    setPreviewLoading(false);
  };

  return { clearSingleFile, resetSelection, cancelTransfer };
}
