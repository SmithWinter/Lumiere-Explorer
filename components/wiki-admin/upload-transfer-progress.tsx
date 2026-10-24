import { formatBytes } from "@/lib/wiki-formatters";
import type { UploadProgress } from "@/lib/wiki-upload";

type UploadTransferProgressProps = {
  fileName: string;
  progress: UploadProgress;
  onCancel: () => void;
};

/** Percent, speed, retry state and a cancel button for one file being sent to the server. */
export function UploadTransferProgress({ fileName, progress, onCancel }: UploadTransferProgressProps) {
  const speed = !progress.retrying && progress.bytesPerSecond > 0 ? ` · ${formatBytes(progress.bytesPerSecond)}/giây` : "";
  const retryNote = progress.retrying && progress.retryInMs !== null
    ? ` · Mất kết nối, thử lại sau ${Math.max(1, Math.ceil(progress.retryInMs / 1000))} giây`
    : "";
  return (
    <div className="wiki-upload-progress-card" role="status" aria-live="polite">
      <div className="wiki-upload-progress-heading">
        <strong>{progress.retrying ? "Đang thử lại…" : "Đang tải lên"}</strong>
        <span title={fileName}>{progress.percent}%</span>
      </div>
      <progress value={progress.loadedBytes} max={Math.max(1, progress.totalBytes)} aria-label={`Tiến độ tải lên ${fileName}`} />
      <div className="wiki-upload-progress-meta">
        <span>{formatBytes(progress.loadedBytes)} / {formatBytes(progress.totalBytes)}{speed}{retryNote}</span>
        <button className="wiki-tertiary-button" type="button" onClick={onCancel}>Huỷ tải lên</button>
      </div>
    </div>
  );
}
