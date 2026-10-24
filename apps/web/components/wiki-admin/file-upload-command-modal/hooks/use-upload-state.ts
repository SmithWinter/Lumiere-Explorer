import { useMemo, useRef, useState } from "react";

import { type WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { type FolderUploadProgress, type FolderUploadProgressItem } from "@/lib/wiki-folder-upload";
import { type WikiFolderDropManifest } from "@/lib/wiki-folder-drop";
import {
  classifyWikiUpload,
  documentUploadValidationMessage,
  flowUploadValidationMessage,
} from "@/lib/wiki-validation";
import type { FileUploadCommandModalProps, InspectionState, PreviewFile } from "../types";
import { useResumableUpload, type UploadTransfer } from "./use-resumable-upload";

/** All state of the upload dialog plus the values derived from it. */
export function useUploadState({
  destinationCategoryId,
  destinationLabel,
  initialFile,
  initialManifest,
  workspaceBusy,
  onClose,
  onInspect,
  onSubmit,
  onFolderCompleted,
  onUnauthorized,
}: FileUploadCommandModalProps) {
  const categoryId = destinationCategoryId;
  const [file, setFile] = useState<File | null>(initialFile);
  const [manifest, setManifest] = useState<WikiFolderDropManifest | null>(initialManifest);
  const [inspection, setInspection] = useState<InspectionState>(null);
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [markdownPreview, setMarkdownPreview] = useState("");
  const [isDropActive, setIsDropActive] = useState(false);
  const [isBatchUploading, setIsBatchUploading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<FolderUploadProgress | null>(null);
  const [activeBytes, setActiveBytes] = useState<Record<string, number>>({});
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchTransfer, setBatchTransfer] = useState<UploadTransfer | null>(null);
  const { transfer, ensureUploaded, discardUpload, markUploadStale, markUploadRejected, markUploadConsumed } = useResumableUpload();
  const [overwriteRequest, setOverwriteRequest] = useState<WikiConfirmRequest | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const inspectionRequestRef = useRef(0);
  const uploadControllerRef = useRef<AbortController | null>(null);

  const isBatch = Boolean(manifest);
  const selectedKind = classifyWikiUpload(file);
  const selectedFileError = selectedKind === "archify"
    ? inspection?.status === "invalid" ? inspection.message : flowUploadValidationMessage(file)
    : selectedKind === "document"
      ? documentUploadValidationMessage(file)
      : file ? "Chỉ nhận tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP." : "Vui lòng chọn tệp.";
  const selectedPreviewUrl = useMemo(() => {
    if (!previewFile || !/\.(pdf|png|jpe?g|gif|webp)$/i.test(previewFile.file.name)) {
      return null;
    }
    return URL.createObjectURL(previewFile.file);
  }, [previewFile]);

  const eligibleCount = manifest?.entries.filter((entry) => entry.status === "eligible").length ?? 0;
  const progressItems = batchProgress?.items ?? manifest?.entries.map((entry, index) => ({
    itemId: `scan-${index}`,
    clientId: `scan-${index}`,
    relativePath: entry.relativePath,
    categoryPath: entry.relativePath.split("/").slice(0, -1),
    fileKind: entry.fileKind,
    sizeBytes: entry.sizeBytes,
    uploadedBytes: 0,
    status: entry.status === "eligible" ? "queued" : "skipped",
    ...(entry.reason ? { error: entry.reason } : {}),
  } satisfies FolderUploadProgressItem)) ?? [];
  const counts = batchProgress?.counts ?? {
    total: manifest?.entries.length ?? 0,
    eligible: eligibleCount,
    queued: eligibleCount,
    uploading: 0,
    validating: 0,
    stored: 0,
    skipped: (manifest?.entries.length ?? 0) - eligibleCount,
    failed: 0,
  };
  const bytesTotal = batchProgress?.bytesTotal ?? manifest?.entries.filter((entry) => entry.status === "eligible").reduce((total, entry) => total + entry.sizeBytes, 0) ?? 0;
  const activeUploadedBytes = Object.values(activeBytes).reduce((total, value) => total + value, 0);
  const displayedUploadedBytes = Math.min(bytesTotal, (batchProgress?.bytesUploaded ?? 0) + activeUploadedBytes);
  const busy = workspaceBusy || previewLoading || isBatchUploading || transfer !== null;

  return {
    file,
    manifest,
    inspection,
    previewFile,
    previewOpen,
    previewLoading,
    markdownPreview,
    isDropActive,
    isBatchUploading,
    batchProgress,
    activeBytes,
    batchError,
    batchTransfer,
    transfer,
    overwriteRequest,
    ensureUploaded,
    discardUpload,
    markUploadStale,
    markUploadRejected,
    markUploadConsumed,
    setBatchTransfer,
    setFile,
    setManifest,
    setInspection,
    setPreviewFile,
    setPreviewOpen,
    setPreviewLoading,
    setMarkdownPreview,
    setIsDropActive,
    setIsBatchUploading,
    setBatchProgress,
    setActiveBytes,
    setBatchError,
    setOverwriteRequest,
    fileInputRef,
    folderInputRef,
    inspectionRequestRef,
    uploadControllerRef,
    categoryId,
    isBatch,
    selectedKind,
    selectedFileError,
    selectedPreviewUrl,
    eligibleCount,
    progressItems,
    counts,
    bytesTotal,
    activeUploadedBytes,
    displayedUploadedBytes,
    busy,
    destinationLabel,
    initialFile,
    initialManifest,
    workspaceBusy,
    onClose,
    onInspect,
    onSubmit,
    onFolderCompleted,
    onUnauthorized,
  };
}

export type UploadState = ReturnType<typeof useUploadState>;
