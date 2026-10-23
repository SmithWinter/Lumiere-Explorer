import {
  Blueprint,
  CheckCircle,
  Eye,
  FileImage,
  FilePdf,
  FileText,
  FolderOpen,
  WarningCircle,
} from "@phosphor-icons/react";
import { formatBytes } from "@/lib/wiki-formatters";
import type { UploadState } from "../hooks/use-upload-state";
import type { UploadHandlers } from "../types";
import { itemStatusLabel } from "../lib/item-status-label";

type BatchQueueProps = {
  upload: UploadState;
  handlers: UploadHandlers;
};

export function BatchQueue({ upload, handlers }: BatchQueueProps) {
  const { file, manifest, progressItems, busy } = upload;
  const { handlePreview } = handlers;

  return (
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
}
