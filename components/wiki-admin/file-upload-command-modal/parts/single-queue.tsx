import {
  Blueprint,
  CheckCircle,
  Eye,
  FileImage,
  FilePdf,
  FileText,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { formatBytes } from "@/lib/wiki-formatters";
import type { UploadState } from "../hooks/use-upload-state";
import type { UploadHandlers } from "../types";

type SingleQueueProps = {
  upload: UploadState;
  handlers: UploadHandlers;
};

export function SingleQueue({ upload, handlers }: SingleQueueProps) {
  const { file, selectedKind, selectedFileError, busy } = upload;
  const { handlePreview, clearSingleFile } = handlers;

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
}
