import { UploadActivityMeter } from "@/components/wiki-admin/upload-activity-meter";
import { UploadTransferProgress } from "@/components/wiki-admin/upload-transfer-progress";
import { formatBytes } from "@/lib/wiki-formatters";
import type { UploadState } from "../hooks/use-upload-state";
import type { UploadHandlers } from "../types";
import { jobStatusLabel } from "../lib/job-status-label";
import { SingleQueue } from "./single-queue";
import { BatchQueue } from "./batch-queue";

type QueuePanelProps = {
  upload: UploadState;
  handlers: UploadHandlers;
};

export function QueuePanel({ upload, handlers }: QueuePanelProps) {
  const { file, isBatchUploading, batchProgress, batchTransfer, transfer, inspection, isBatch, selectedKind, eligibleCount, counts, bytesTotal, displayedUploadedBytes, busy } = upload;
  const activeTransfer = isBatch ? batchTransfer : transfer;

  return (
    <section className="wiki-upload-queue-panel" aria-labelledby="wiki-upload-queue-title">
      <div className="wiki-upload-section-heading wiki-upload-queue-heading">
        <div>
          <span className="wiki-upload-kicker">Hàng đợi</span>
          <h3 id="wiki-upload-queue-title">Tệp sắp tải</h3>
        </div>
        <span className="wiki-upload-count-badge">{isBatch ? `${eligibleCount} tệp` : file ? "1 tệp" : "0 tệp"}</span>
      </div>
      {isBatch ? <BatchQueue upload={upload} handlers={handlers} /> : <SingleQueue upload={upload} handlers={handlers} />}
      {batchProgress ? (
        <div className="wiki-upload-progress-card">
          <div className="wiki-upload-progress-heading"><strong>{jobStatusLabel(batchProgress.status)}</strong><span>{counts.stored}/{counts.eligible} tệp đã lưu</span></div>
          <progress value={bytesTotal > 0 ? displayedUploadedBytes : counts.stored} max={bytesTotal > 0 ? bytesTotal : Math.max(1, counts.total)} aria-label="Tiến độ tải tệp lên" />
          <div className="wiki-upload-progress-meta"><span>{formatBytes(displayedUploadedBytes)} / {formatBytes(bytesTotal)}</span><span>{counts.failed} thất bại · {counts.skipped} bỏ qua</span></div>
        </div>
      ) : null}
      {activeTransfer ? <UploadTransferProgress fileName={activeTransfer.fileName} progress={activeTransfer.progress} onCancel={handlers.cancelTransfer} /> : null}
      {!isBatch && inspection?.status === "valid" && inspection.result.previewTooLarge ? (
        <div className="wiki-upload-notice" role="status">Tệp quá lớn để xem trước. Bạn vẫn có thể tải tệp lên bình thường.</div>
      ) : null}
      {busy && selectedKind !== "archify" && !isBatchUploading && !transfer ? <UploadActivityMeter label="Đang lưu tệp..." detail="Đang tải tệp vào thư mục hiện tại." /> : null}
    </section>
  );
}
