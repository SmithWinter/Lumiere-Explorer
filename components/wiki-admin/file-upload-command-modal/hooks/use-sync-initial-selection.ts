import { useEffect } from "react";


import type { UploadState } from "./use-upload-state";

/** Resets the dialog when a different file or folder is dropped onto it. */
export function useSyncInitialSelection(upload: UploadState) {
  const { setFile, setManifest, setInspection, setPreviewFile, setPreviewOpen, setBatchProgress, setBatchError, setOverwriteRequest, initialFile, initialManifest } = upload;

  useEffect(() => {
    setFile(initialFile);
    setManifest(initialManifest);
    setInspection(null);
    setPreviewFile(null);
    setPreviewOpen(false);
    setBatchProgress(null);
    setBatchError(null);
    setOverwriteRequest(null);
  }, [initialFile, initialManifest]);
}
