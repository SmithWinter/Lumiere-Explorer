"use client";

import {
  ArrowLeft,
  Blueprint,
  CheckCircle,
  Eye,
  FileImage,
  FilePdf,
  FileText,
  FolderOpen,
  SpinnerGap,
  UploadSimple,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type FormEvent } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { FlowPlayer } from "@/components/wiki-admin/flow-player";
import { UploadActivityMeter } from "@/components/wiki-admin/upload-activity-meter";
import { WikiConfirmModal, type WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { archifyUploadErrorMessage, ARCHIFY_ZIP_ONLY_MESSAGE } from "@/lib/wiki-errors";
import { formatBytes } from "@/lib/wiki-formatters";
import { isUnauthorizedError } from "@/lib/wiki-api";
import { uploadConflictsFromError } from "@/lib/wiki-upload-conflicts";
import { runFolderUploadJob, type FolderUploadProgress, type FolderUploadProgressItem } from "@/lib/wiki-folder-upload";
import {
  appendWikiFilesDropManifest,
  collectWikiFolderDrop,
  createWikiFilesDropManifest,
  type WikiFolderDropManifest,
} from "@/lib/wiki-folder-drop";
import {
  classifyWikiUpload,
  documentUploadValidationMessage,
  flowUploadValidationMessage,
} from "@/lib/wiki-validation";
import type { FlowUploadInspection, UploadedFlow, WikiDocument, WikiUploadConflict } from "@/lib/wiki-types";

type InspectionState =
  | { status: "valid"; result: FlowUploadInspection }
  | { status: "invalid"; message: string }
  | null;

export type UnifiedUploadDetails = {
  title: string;
  categoryId: string | null;
  file: File;
};

export type UnifiedUploadResult =
  | { kind: "flow"; item: UploadedFlow }
  | { kind: "document"; item: WikiDocument };

type FileUploadCommandModalProps = {
  destinationCategoryId: string | null;
  destinationLabel: string;
  initialFile: File | null;
  initialManifest: WikiFolderDropManifest | null;
  workspaceBusy: boolean;
  onClose: () => void;
  onInspect: (file: File) => Promise<FlowUploadInspection | null>;
  onSubmit: (details: UnifiedUploadDetails, overwrite?: boolean) => Promise<UnifiedUploadResult | null>;
  onFolderCompleted: (progress: FolderUploadProgress) => void;
  onUnauthorized: (message: string) => void;
};

type PreviewFile = {
  file: File;
  label: string;
};

function titleFromFile(file: File | null) {
  if (!file) {
    return "";
  }
  return file.name.replace(/\.[^.]+$/, "").trim() || file.name;
}

function itemStatusLabel(item: FolderUploadProgressItem) {
  switch (item.status) {
    case "queued": return "Đang chờ";
    case "uploading": return "Đang upload";
    case "validating": return "Đang kiểm tra";
    case "stored": return "Đã lưu";
    case "skipped": return "Đã bỏ qua";
    default: return "Thất bại";
  }
}

function jobStatusLabel(status: FolderUploadProgress["status"] | null) {
  switch (status) {
    case "completed": return "Đã hoàn tất";
    case "completed_with_errors": return "Hoàn tất với một số tệp chưa tải lên";
    case "failed": return "Tải lên thất bại";
    case "expired": return "Tải lên đã hết thời gian chờ";
    default: return "Sẵn sàng upload";
  }
}

function uploadConflictDetails(conflicts: WikiUploadConflict[]) {
  return (
    <ul className="wiki-upload-conflict-list">
      {conflicts.map((conflict) => (
        <li key={`${conflict.kind}-${conflict.id}`}>
          <strong>{conflict.fileName}</strong>
          <span>{conflict.incomingPath ? `Tải lên từ ${conflict.incomingPath} · ` : ""}{conflict.folderLabel}</span>
        </li>
      ))}
    </ul>
  );
}

export function FileUploadCommandModal({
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
  const [overwriteRequest, setOverwriteRequest] = useState<WikiConfirmRequest | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const inspectionRequestRef = useRef(0);
  const uploadControllerRef = useRef<AbortController | null>(null);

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

  useEffect(() => () => {
    if (selectedPreviewUrl) {
      URL.revokeObjectURL(selectedPreviewUrl);
    }
  }, [selectedPreviewUrl]);

  useEffect(() => {
    if (!previewOpen || !previewFile || !/\.(md|markdown)$/i.test(previewFile.file.name)) {
      setMarkdownPreview("");
      return undefined;
    }
    let cancelled = false;
    setPreviewLoading(true);
    void previewFile.file.text().then((text) => {
      if (!cancelled) {
        setMarkdownPreview(text);
      }
    }).catch(() => {
      if (!cancelled) {
        setMarkdownPreview("Không thể đọc nội dung Markdown để xem trước.");
      }
    }).finally(() => {
      if (!cancelled) {
        setPreviewLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [previewFile, previewOpen]);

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

  const chooseSingleFile = useCallback((nextFile: File) => {
    inspectionRequestRef.current += 1;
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
  }, [inspectArchify]);

  const appendManifest = useCallback((nextManifest: WikiFolderDropManifest) => {
    const currentManifest = manifest ?? (file ? createWikiFilesDropManifest([file]) : null);
    const combinedManifest = currentManifest
      ? appendWikiFilesDropManifest(currentManifest, nextManifest)
      : nextManifest;
    inspectionRequestRef.current += 1;
    setFile(null);
    setInspection(null);
    setPreviewFile(null);
    setPreviewOpen(false);
    setBatchError(null);
    setBatchProgress(null);
    setManifest(combinedManifest);
  }, [file, manifest]);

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

  const startBatchUpload = async (overwrite = false) => {
    if (!manifest || isBatchUploading) {
      return;
    }
    const eligibleCount = manifest.entries.filter((entry) => entry.status === "eligible").length;
    if (eligibleCount === 0) {
      return;
    }
    const controller = new AbortController();
    uploadControllerRef.current = controller;
    setIsBatchUploading(true);
    setBatchError(null);
    try {
      const finalProgress = await runFolderUploadJob(manifest, categoryId, {
        signal: controller.signal,
        onProgress: (nextProgress) => {
          setBatchProgress(nextProgress);
          setActiveBytes((current) => {
            const next = { ...current };
            for (const item of nextProgress.items) {
              if (item.status !== "uploading" && item.status !== "validating") {
                delete next[item.itemId];
              }
            }
            return next;
          });
        },
        onItemProgress: (itemId, loadedBytes) => setActiveBytes((current) => ({ ...current, [itemId]: loadedBytes })),
      }, overwrite);
      setBatchProgress(finalProgress);
      onFolderCompleted(finalProgress);
    } catch (error) {
      if (!controller.signal.aborted) {
        const conflicts = uploadConflictsFromError(error);
        if (conflicts.length > 0) {
          setOverwriteRequest({
            title: "Ghi đè tệp trùng tên?",
            message: "Các tệp dưới đây đã tồn tại ở đúng thư mục đích. Nếu tiếp tục, nội dung hiện tại sẽ được thay thế và phiên bản cũ vẫn được giữ trong lịch sử.",
            details: uploadConflictDetails(conflicts),
            confirmLabel: "Ghi đè tệp",
            tone: "warning",
            onConfirm: () => startBatchUpload(true),
          });
        } else if (isUnauthorizedError(error)) {
          onUnauthorized("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
          setBatchError("Không thể hoàn tất tải thư mục lên. Hãy thử lại các tệp chưa lưu.");
        }
      }
    } finally {
      uploadControllerRef.current = null;
      setIsBatchUploading(false);
    }
  };

  const submitSingle = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!file || selectedFileError || workspaceBusy || previewLoading) {
      return;
    }
    if (selectedKind === "archify" && inspection?.status !== "valid") {
      await inspectArchify(file, true);
      return;
    }
    const details = {
      title: titleFromFile(file),
      categoryId,
      file,
    } satisfies UnifiedUploadDetails;
    let result: UnifiedUploadResult | null = null;
    try {
      result = await onSubmit(details);
    } catch (error) {
      const conflicts = uploadConflictsFromError(error);
      if (conflicts.length === 0) {
        setBatchError("Không thể lưu tệp. Hãy thử lại.");
        return;
      }
      setOverwriteRequest({
        title: "Ghi đè tệp trùng tên?",
        message: "Tệp này đã tồn tại ở đúng thư mục đích. Nếu tiếp tục, nội dung hiện tại sẽ được thay thế và phiên bản cũ vẫn được giữ trong lịch sử.",
        details: uploadConflictDetails(conflicts),
        confirmLabel: "Ghi đè tệp",
        tone: "warning",
        onConfirm: async () => {
          const overwritten = await onSubmit(details, true);
          if (overwritten) {
            setOverwriteRequest(null);
            onClose();
          }
        },
      });
      return;
    }
    if (result) {
      onClose();
    }
  };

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
  const busy = workspaceBusy || previewLoading || isBatchUploading;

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

  const renderPreview = () => {
    if (!previewOpen || !previewFile) {
      return null;
    }
    const kind = classifyWikiUpload(previewFile.file);
    return (
      <div className="wiki-unified-upload-preview" aria-label={`Xem trước ${previewFile.label}`}>
        <div className="wiki-unified-upload-preview-toolbar">
          <button className="wiki-secondary-button" type="button" onClick={() => setPreviewOpen(false)} disabled={busy}>
            <ArrowLeft size={18} weight="duotone" /> Quay lại danh sách
          </button>
          <strong>{previewFile.label}</strong>
        </div>
        {kind === "archify" && inspection?.status === "valid" ? (
          <FlowPlayer
            ariaLabel="Xem trước gói Archify"
            title={`${previewFile.label} - bản xem trước`}
            toolbarLabel="Xem trước Archify"
            entrypointLabel="Chưa lưu"
            srcDoc={inspection.result.previewHtml}
            frameClassName="wiki-unified-upload-preview-frame"
          />
        ) : kind === "document" && /\.pdf$/i.test(previewFile.file.name) && selectedPreviewUrl ? (
          <iframe className="wiki-unified-upload-pdf-preview" title={`Xem trước ${previewFile.label}`} src={selectedPreviewUrl} />
        ) : kind === "document" && /\.(png|jpe?g|gif|webp)$/i.test(previewFile.file.name) && selectedPreviewUrl ? (
          <img className="wiki-unified-upload-image-preview" src={selectedPreviewUrl} alt={`Xem trước ${previewFile.label}`} />
        ) : kind === "document" ? (
          <pre className="wiki-unified-upload-markdown-preview">{previewLoading ? "Đang đọc Markdown…" : markdownPreview}</pre>
        ) : (
          <div className="wiki-unified-upload-preview-error" role="alert">{inspection?.status === "invalid" ? inspection.message : "Tệp không hỗ trợ xem trước."}</div>
        )}
        {kind === "archify" && inspection?.status === "invalid" ? <div className="wiki-unified-upload-preview-error" role="alert">{inspection.message}</div> : null}
      </div>
    );
  };

  const renderSingleQueue = () => {
    if (!file) {
      return (
        <div className="wiki-upload-queue-empty">
          <FileText size={28} weight="duotone" aria-hidden="true" />
          <strong>Chưa có tệp trong hàng đợi</strong>
          <span>Chọn hoặc kéo thả tệp để xem danh sách trước khi tải lên.</span>
        </div>
      );
    }

    const fileIcon = selectedKind === "document" && /\.pdf$/i.test(file.name)
      ? <FilePdf size={22} weight="duotone" aria-hidden="true" />
      : selectedKind === "document" && /\.(png|jpe?g|gif|webp)$/i.test(file.name)
        ? <FileImage size={22} weight="duotone" aria-hidden="true" />
      : selectedKind === "archify"
        ? <Blueprint size={22} weight="duotone" aria-hidden="true" />
      : <FileText size={22} weight="duotone" aria-hidden="true" />;

    return (
      <div className={`wiki-upload-queue-row${selectedFileError ? " is-invalid" : " is-ready"}`}>
        <div className="wiki-upload-queue-icon">{fileIcon}</div>
        <div className="wiki-upload-queue-copy">
          <strong title={file.name}>{file.name}</strong>
          <span>{selectedKind === "archify" ? "Archify" : /\.pdf$/i.test(file.name) ? "PDF" : /\.(png|jpe?g|gif|webp)$/i.test(file.name) ? "Hình ảnh" : "Markdown"} · {formatBytes(file.size)}</span>
        </div>
        <span className="wiki-upload-queue-state">
          {selectedFileError ? <WarningCircle size={16} weight="duotone" aria-hidden="true" /> : <CheckCircle size={16} weight="duotone" aria-hidden="true" />}
          {selectedFileError ? "Kiểm tra lại" : "Sẵn sàng"}
        </span>
        <div className="wiki-upload-queue-actions">
          <button className="wiki-upload-queue-action" type="button" aria-label={`Xem trước ${file.name}`} onClick={() => void handlePreview(file)} disabled={busy || Boolean(selectedFileError)}>
            <Eye size={17} weight="duotone" aria-hidden="true" />
            <span>Xem trước</span>
          </button>
          <button className="wiki-upload-queue-remove" type="button" aria-label="Bỏ chọn tệp" onClick={clearSingleFile} disabled={busy}>
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  const renderBatchQueue = () => (
    <div className="wiki-upload-queue-list" aria-label="Danh sách tệp trong lượt tải lên">
      {progressItems.map((item) => (
        <div className={`wiki-upload-queue-row is-${item.status}`} key={item.itemId}>
          <div className="wiki-upload-queue-icon">
            {item.status === "stored" ? <CheckCircle size={21} weight="duotone" aria-hidden="true" /> : item.status === "failed" ? <WarningCircle size={21} weight="duotone" aria-hidden="true" /> : item.fileKind === "archify" ? <Blueprint size={21} weight="duotone" aria-hidden="true" /> : item.fileKind === "document" && /\.pdf$/i.test(item.relativePath) ? <FilePdf size={21} weight="duotone" aria-hidden="true" /> : item.fileKind === "document" && /\.(png|jpe?g|gif|webp)$/i.test(item.relativePath) ? <FileImage size={21} weight="duotone" aria-hidden="true" /> : item.fileKind === "document" ? <FileText size={21} weight="duotone" aria-hidden="true" /> : <FolderOpen size={21} weight="duotone" aria-hidden="true" />}
          </div>
          <div className="wiki-upload-queue-copy">
            <strong title={item.relativePath}>{item.relativePath}</strong>
            <span>{itemStatusLabel(item)} · {formatBytes(item.sizeBytes)}{item.error ? ` · ${item.error}` : ""}</span>
          </div>
          <span className="wiki-upload-queue-state">
            {item.status === "stored" ? <CheckCircle size={16} weight="duotone" aria-hidden="true" /> : item.status === "failed" ? <WarningCircle size={16} weight="duotone" aria-hidden="true" /> : null}
            {itemStatusLabel(item)}
          </span>
          {item.status === "queued" && manifest?.entries.find((entry) => entry.relativePath === item.relativePath)?.file ? (
            <button className="wiki-upload-queue-action" type="button" onClick={() => { const entry = manifest.entries.find((candidate) => candidate.relativePath === item.relativePath); if (entry?.file) void handlePreview(entry.file, entry.relativePath); }} disabled={busy}>
              <Eye size={17} weight="duotone" aria-hidden="true" />
              <span>Xem trước</span>
            </button>
          ) : <span className="wiki-upload-queue-spacer" aria-hidden="true" />}
        </div>
      ))}
    </div>
  );

  return (
    <>
      <AdminCommandModal
      eyebrow={previewOpen ? "Tệp · Xem trước" : isBatch ? "Tệp và thư mục · Tải lên" : "Tệp · Tải lên"}
      title={previewOpen ? "Xem trước tệp" : isBatch ? "Tải tệp và thư mục lên" : "Tải tệp lên"}
      icon={previewOpen ? <Eye size={22} weight="duotone" /> : <UploadSimple size={22} weight="duotone" />}
      busy={busy}
      onClose={onClose}
      closeLabel="Đóng tải tệp lên"
      className="wiki-unified-upload-modal wiki-unified-upload-redesign"
    >
      {previewOpen ? renderPreview() : (
        <div className="wiki-upload-shell" aria-live="polite" aria-busy={busy}>
          <div className="wiki-upload-context-bar" aria-label="Thư mục đích">
            <div className="wiki-upload-context-main">
              <span>Thư mục đích</span>
              <strong><FolderOpen size={20} weight="duotone" aria-hidden="true" />{destinationLabel}</strong>
            </div>
            <span className="wiki-upload-context-note">Vị trí cố định theo thư mục đang mở</span>
          </div>

          <div className="wiki-upload-workspace">
            <section className="wiki-upload-add-panel" aria-labelledby="wiki-upload-add-title">
              <div className="wiki-upload-section-heading">
                <span className="wiki-upload-kicker">Thêm nguồn</span>
                <h3 id="wiki-upload-add-title">Đưa tệp vào đây</h3>
                <p>Kéo thả trực tiếp hoặc chọn từ máy. Thư mục sẽ được đọc theo cấu trúc bên trong.</p>
              </div>
              <div
                className={`wiki-upload-dropzone${isDropActive ? " is-dragging" : ""}`}
                onDragOver={(event) => { event.preventDefault(); setIsDropActive(true); }}
                onDragLeave={() => setIsDropActive(false)}
                onDrop={handleDrop}
                role="group"
                aria-label="Thêm tệp và thư mục vào hàng đợi"
              >
                <div className="wiki-upload-dropzone-icon"><UploadSimple size={25} weight="duotone" aria-hidden="true" /></div>
                <strong>{isDropActive ? "Thả để thêm vào hàng đợi" : "Kéo thả để thêm tệp hoặc thư mục"}</strong>
                <span>Archify, PDF, Markdown, PNG/JPEG/GIF/WebP · tối đa 512 MB mỗi tệp</span>
                <div className="wiki-upload-source-actions">
                  <button className="wiki-secondary-button" type="button" onClick={() => fileInputRef.current?.click()} disabled={busy}>
                    <FileText size={17} weight="duotone" aria-hidden="true" /> Chọn tệp
                  </button>
                  <button className="wiki-tertiary-button wiki-upload-folder-button" type="button" onClick={() => folderInputRef.current?.click()} disabled={busy}>
                    <FolderOpen size={17} weight="duotone" aria-hidden="true" /> Chọn thư mục
                  </button>
                </div>
                <input ref={fileInputRef} type="file" multiple accept=".archify,.pdf,.md,.markdown,.png,.jpg,.jpeg,.gif,.webp,application/pdf,text/markdown,image/png,image/jpeg,image/gif,image/webp" onChange={(event) => chooseFiles(Array.from(event.target.files ?? []))} disabled={busy} />
                <input {...({ webkitdirectory: "", directory: "" } as Record<string, string>)} ref={folderInputRef} type="file" multiple onChange={(event) => chooseFiles(Array.from(event.target.files ?? []))} disabled={busy} />
              </div>
              {manifest?.errors.length ? <div className="wiki-upload-notice" role="status">{manifest.errors.join(" ")}</div> : null}
              {batchError ? <div className="wiki-upload-notice is-error" role="alert">{batchError}</div> : null}
              {file && selectedFileError ? <span className="wiki-form-error" role="alert">{selectedFileError}</span> : null}
              <div className="wiki-upload-guidance">
                <FolderOpen size={17} weight="duotone" aria-hidden="true" />
                <span>Có thể thêm nhiều lần; tệp mới sẽ nối vào hàng đợi và lưu trong thư mục đích.</span>
              </div>
            </section>

            <section className="wiki-upload-queue-panel" aria-labelledby="wiki-upload-queue-title">
              <div className="wiki-upload-section-heading wiki-upload-queue-heading">
                <div>
                  <span className="wiki-upload-kicker">Hàng đợi</span>
                  <h3 id="wiki-upload-queue-title">Tệp sắp tải</h3>
                </div>
                <span className="wiki-upload-count-badge">{isBatch ? `${eligibleCount} tệp` : file ? "1 tệp" : "0 tệp"}</span>
              </div>
              {isBatch ? renderBatchQueue() : renderSingleQueue()}
              {batchProgress ? (
                <div className="wiki-upload-progress-card">
                  <div className="wiki-upload-progress-heading"><strong>{jobStatusLabel(batchProgress.status)}</strong><span>{counts.stored}/{counts.eligible} tệp đã lưu</span></div>
                  <progress value={bytesTotal > 0 ? displayedUploadedBytes : counts.stored} max={bytesTotal > 0 ? bytesTotal : Math.max(1, counts.total)} aria-label="Tiến độ tải tệp lên" />
                  <div className="wiki-upload-progress-meta"><span>{formatBytes(displayedUploadedBytes)} / {formatBytes(bytesTotal)}</span><span>{counts.failed} thất bại · {counts.skipped} bỏ qua</span></div>
                </div>
              ) : null}
              {busy && selectedKind !== "archify" && !isBatchUploading ? <UploadActivityMeter label="Đang lưu tệp..." detail="Đang tải tệp vào thư mục hiện tại." /> : null}
            </section>
          </div>

          <footer className="wiki-upload-footer">
            <div className="wiki-upload-footer-summary">
              <span>Đích lưu</span>
              <strong>{destinationLabel}</strong>
            </div>
            <div className="wiki-upload-footer-actions">
              {(file || manifest) ? <button className="wiki-tertiary-button" type="button" onClick={resetSelection} disabled={busy}>Chọn lại</button> : null}
              <button className="wiki-secondary-button" type="button" onClick={onClose} disabled={busy}>Huỷ</button>
              {!isBatch ? (
                <form onSubmit={(event) => void submitSingle(event)} noValidate>
                  <button className="wiki-primary-button" type="submit" disabled={busy || !file || Boolean(selectedFileError)}>
                    {busy ? <SpinnerGap className="wiki-spin" size={18} /> : <UploadSimple size={18} weight="duotone" aria-hidden="true" />}
                    {busy ? "Đang lưu..." : "Tải tệp lên"}
                  </button>
                </form>
              ) : (
                <button className="wiki-primary-button" type="button" onClick={() => void startBatchUpload()} disabled={busy || eligibleCount === 0 || Boolean(batchProgress && !isBatchUploading)}>
                  {isBatchUploading ? <SpinnerGap className="wiki-spin" size={18} /> : <UploadSimple size={18} weight="duotone" aria-hidden="true" />}
                  {isBatchUploading ? "Đang tải lên..." : batchProgress ? "Đã xử lý" : `Tải ${eligibleCount} tệp lên`}
                </button>
              )}
            </div>
          </footer>
        </div>
      )}
      </AdminCommandModal>
      <WikiConfirmModal request={overwriteRequest} onCancel={() => setOverwriteRequest(null)} />
    </>
  );
}
