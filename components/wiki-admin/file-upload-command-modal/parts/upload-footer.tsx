import { SpinnerGap, UploadSimple } from "@phosphor-icons/react";
import type { UploadState } from "../hooks/use-upload-state";
import type { UploadHandlers } from "../types";

type UploadFooterProps = {
  upload: UploadState;
  handlers: UploadHandlers;
};

export function UploadFooter({ upload, handlers }: UploadFooterProps) {
  const { file, manifest, transfer, isBatchUploading, batchProgress, isBatch, selectedFileError, eligibleCount, busy, destinationLabel, onClose, onSubmit } = upload;
  const { startBatchUpload, submitSingle, resetSelection } = handlers;

  return (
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
              {transfer ? "Đang tải lên..." : busy ? "Đang lưu..." : "Tải tệp lên"}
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
  );
}
