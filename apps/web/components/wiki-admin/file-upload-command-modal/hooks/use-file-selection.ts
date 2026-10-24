import { useCallback } from "react";
import type { DragEvent as ReactDragEvent } from "react";

import {
  appendWikiFilesDropManifest,
  collectWikiFolderDrop,
  createWikiFilesDropManifest,
  type WikiFolderDropManifest,
} from "@/lib/wiki-folder-drop";
import { classifyWikiUpload } from "@/lib/wiki-validation";
import type { UploadState } from "./use-upload-state";

/** Choosing, dropping and previewing files and folders. */
export function useFileSelection(upload: UploadState, inspectArchify: (file: File, openPreview: boolean) => Promise<boolean>) {
  const { file, manifest, previewLoading, isBatchUploading, setFile, setManifest, setInspection, setPreviewFile, setPreviewOpen, setIsDropActive, setBatchProgress, setBatchError, inspectionRequestRef, workspaceBusy, discardUpload } = upload;

  const chooseSingleFile = useCallback((nextFile: File) => {
    inspectionRequestRef.current += 1;
    discardUpload();
    setManifest(null);
    setBatchProgress(null);
    setBatchError(null);
    setFile(nextFile);
    setPreviewFile({ file: nextFile, label: nextFile.name });
    setPreviewOpen(false);
    if (classifyWikiUpload(nextFile) === "archify") {
      void inspectArchify(nextFile, false);
    } else {
      setInspection(null);
    }
  }, [inspectArchify, discardUpload, inspectionRequestRef, setBatchError, setBatchProgress, setFile, setInspection, setManifest, setPreviewFile, setPreviewOpen]);

  const appendManifest = useCallback((nextManifest: WikiFolderDropManifest) => {
    const currentManifest = manifest ?? (file ? createWikiFilesDropManifest([file]) : null);
    const combinedManifest = currentManifest
      ? appendWikiFilesDropManifest(currentManifest, nextManifest)
      : nextManifest;
    inspectionRequestRef.current += 1;
    discardUpload();
    setFile(null);
    setInspection(null);
    setPreviewFile(null);
    setPreviewOpen(false);
    setBatchError(null);
    setBatchProgress(null);
    setManifest(combinedManifest);
  }, [file, manifest, discardUpload, inspectionRequestRef, setBatchError, setBatchProgress, setFile, setInspection, setManifest, setPreviewFile, setPreviewOpen]);

  const chooseFiles = useCallback((files: File[]) => {
    if (files.length === 0) {
      return;
    }
    const hasRelativePath = files.some((candidate) => Boolean((candidate as File & { webkitRelativePath?: string }).webkitRelativePath));
    if (files.length === 1 && !hasRelativePath && !file && !manifest) {
      chooseSingleFile(files[0]);
      return;
    }
    appendManifest(createWikiFilesDropManifest(files));
  }, [appendManifest, chooseSingleFile, file, manifest]);

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDropActive(false);
    if (workspaceBusy || previewLoading || isBatchUploading) {
      return;
    }
    const items = Array.from(event.dataTransfer.items);
    const hasDirectory = items.some((item) => {
      const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => { isDirectory?: boolean } | null }).webkitGetAsEntry?.();
      return Boolean(entry?.isDirectory);
    });
    if (hasDirectory) {
      void collectWikiFolderDrop(items).then((nextManifest) => {
        appendManifest(nextManifest);
      }).catch(() => {
        setBatchError("Không thể đọc thư mục để tải lên.");
      });
      return;
    }
    chooseFiles(Array.from(event.dataTransfer.files));
  };

  const handlePreview = async (nextFile: File, label = nextFile.name) => {
    setPreviewFile({ file: nextFile, label });
    setPreviewOpen(true);
    if (classifyWikiUpload(nextFile) === "archify") {
      await inspectArchify(nextFile, true);
    } else {
      setInspection(null);
    }
  };

  return { chooseFiles, handleDrop, handlePreview };
}
