import { useRef, useState, type DragEvent as ReactDragEvent } from "react";

import { collectWikiFolderDrop, type WikiFolderDropManifest } from "@/lib/wiki-folder-drop";

type UseFileDropOptions = {
  isAdmin: boolean;
  selectedCategoryId: string | null;
  onFilesDrop: (files: File[], categoryId: string | null) => void;
  onFolderDrop: (manifest: WikiFolderDropManifest, categoryId: string | null) => void;
};

/** Drag-and-drop of files and folders onto the directory, including the overlay state. */
export function useFileDrop({ isAdmin, selectedCategoryId, onFilesDrop, onFolderDrop }: UseFileDropOptions) {
  const [isFileDragActive, setIsFileDragActive] = useState(false);
  const [isFolderScanning, setIsFolderScanning] = useState(false);
  const fileDragDepthRef = useRef(0);

  const hasDraggedFile = (event: ReactDragEvent<HTMLElement>) =>
    Array.from(event.dataTransfer.types).includes("Files");

  const handleFileDragEnter = (event: ReactDragEvent<HTMLElement>) => {
    if (!isAdmin || !hasDraggedFile(event)) {
      return;
    }
    event.preventDefault();
    fileDragDepthRef.current += 1;
    setIsFileDragActive(true);
  };

  const handleFileDragOver = (event: ReactDragEvent<HTMLElement>) => {
    if (!isAdmin || !hasDraggedFile(event)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleFileDragLeave = (event: ReactDragEvent<HTMLElement>) => {
    if (!isAdmin || !hasDraggedFile(event)) {
      return;
    }
    event.preventDefault();
    fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
    if (fileDragDepthRef.current === 0) {
      setIsFileDragActive(false);
    }
  };

  const handleFileDrop = (event: ReactDragEvent<HTMLElement>) => {
    if (!isAdmin || !hasDraggedFile(event)) {
      return;
    }
    event.preventDefault();
    fileDragDepthRef.current = 0;
    setIsFileDragActive(false);
    const items = Array.from(event.dataTransfer.items);
    const hasDirectory = items.some((item) => {
      const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => { isDirectory?: boolean } | null }).webkitGetAsEntry?.();
      return Boolean(entry?.isDirectory);
    });
    if (hasDirectory) {
      setIsFolderScanning(true);
      void collectWikiFolderDrop(items)
        .then((manifest) => onFolderDrop(manifest, selectedCategoryId))
        .catch(() => onFolderDrop({ rootName: "Thư mục", entries: [], errors: ["Không thể đọc thư mục để tải lên."], totalBytes: 0 }, selectedCategoryId))
        .finally(() => setIsFolderScanning(false));
      return;
    }

    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) {
      onFilesDrop(files, selectedCategoryId);
    }
  };

  return { isFileDragActive, isFolderScanning, handleFileDragEnter, handleFileDragOver, handleFileDragLeave, handleFileDrop };
}
