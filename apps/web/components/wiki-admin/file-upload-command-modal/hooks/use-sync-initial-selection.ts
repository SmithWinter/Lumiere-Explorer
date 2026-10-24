import { useEffect, useEffectEvent, useRef } from "react";


import type { UploadState } from "./use-upload-state";

/** Resets the dialog when a different file or folder is dropped onto it. */
export function useSyncInitialSelection(upload: UploadState) {
  const { setFile, setManifest, setInspection, setPreviewFile, setPreviewOpen, setBatchProgress, setBatchError, setOverwriteRequest, initialFile, initialManifest, discardUpload } = upload;

  const seenSelectionRef = useRef<{ file: File | null; manifest: unknown } | null>(null);

  const resetToInitialSelection = useEffectEvent(() => {
    const seen = seenSelectionRef.current;
    if (seen && (seen.file !== initialFile || seen.manifest !== initialManifest)) {
      discardUpload();
    }
    seenSelectionRef.current = { file: initialFile, manifest: initialManifest };
    setFile(initialFile);
    setManifest(initialManifest);
    setInspection(null);
    setPreviewFile(null);
    setPreviewOpen(false);
    setBatchProgress(null);
    setBatchError(null);
    setOverwriteRequest(null);
  });

  useEffect(() => {
    resetToInitialSelection();
  }, [initialFile, initialManifest]);
}
