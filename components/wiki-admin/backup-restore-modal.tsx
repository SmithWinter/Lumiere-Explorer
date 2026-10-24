"use client";

import {
  ArrowLeft,
  CheckCircle,
  FolderOpen,
  LockKey,
  SpinnerGap,
  UploadSimple,
  WarningCircle,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { UploadTransferProgress } from "@/components/wiki-admin/upload-transfer-progress";
import { ApiRequestError, LONG_OPERATION_TIMEOUT_MS, apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { operationBusyMessage, retryWhileOperationBusy } from "@/lib/wiki-operation-busy";
import { showWikiToast } from "@/lib/wiki-notifications";
import { forgetUpload, isUploadCancelled, releaseUpload, uploadResumable, type UploadProgress } from "@/lib/wiki-upload";
import { backupUploadValidationMessage, BACKUP_PASSWORD_MIN_LENGTH } from "@/lib/wiki-validation";
import type {
  BackupInspectResponse,
  BackupRestoreSummary,
  WikiApiData,
} from "@/lib/wiki-types";

type BackupRestoreModalProps = {
  currentData: WikiApiData;
  onClose: () => void;
  onSuccess: (summary: BackupRestoreSummary) => void;
  onUnauthorized: (message: string) => void;
  page?: boolean;
};

export function BackupRestoreModal({ currentData, onClose, onSuccess, onUnauthorized, page = false }: BackupRestoreModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [preview, setPreview] = useState<BackupInspectResponse | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<{ fileName: string; progress: UploadProgress } | null>(null);
  // The upload of the chosen file: kept across a wrong password so the file is sent only once.
  const uploadRef = useRef<{ file: File; controller: AbortController; uploadId: string | null } | null>(null);

  /** Stops a running transfer, or releases a finished upload nothing used. */
  const discardUpload = useCallback(() => {
    const current = uploadRef.current;
    uploadRef.current = null;
    setTransfer(null);
    if (!current) {
      return;
    }
    if (current.uploadId) {
      void releaseUpload(current.uploadId);
    } else {
      current.controller.abort();
    }
  }, []);

  useEffect(() => discardUpload, [discardUpload]);

  const uploadBackup = async (candidateFile: File) => {
    const existing = uploadRef.current;
    if (existing?.file === candidateFile && existing.uploadId) {
      return existing.uploadId;
    }
    discardUpload();
    const current = { file: candidateFile, controller: new AbortController(), uploadId: null as string | null };
    uploadRef.current = current;
    try {
      const { uploadId } = await uploadResumable(candidateFile, {
        kind: "backup",
        signal: current.controller.signal,
        onProgress: (progress) => {
          if (uploadRef.current === current) {
            setTransfer({ fileName: candidateFile.name, progress });
          }
        },
      });
      current.uploadId = uploadId;
      return uploadId;
    } catch (uploadError) {
      if (uploadRef.current === current) {
        uploadRef.current = null;
      }
      throw uploadError;
    } finally {
      if (uploadRef.current === current) {
        setTransfer(null);
      }
    }
  };

  const cancelUpload = () => {
    discardUpload();
    setFile(null);
    setBusy(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const inspect = async (candidateFile: File | null = file, candidatePassword = password) => {
    const validationError = backupUploadValidationMessage(candidateFile);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!candidateFile) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const uploadId = await uploadBackup(candidateFile);
      const result = await retryWhileOperationBusy(() => apiRequest<BackupInspectResponse>("/wiki/database/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId, ...(candidatePassword ? { password: candidatePassword } : {}) }),
        timeoutMs: LONG_OPERATION_TIMEOUT_MS,
      }), { onWaiting: (delayMs) => showWikiToast(operationBusyMessage(delayMs), "info") });
      // A successful inspect hands the upload over to the server, which releases it.
      forgetUpload(uploadId);
      uploadRef.current = null;
      setPreview(result);
      setNeedsPassword(false);
    } catch (requestError) {
      if (isUploadCancelled(requestError)) {
        return;
      }
      const passwordProblem = requestError instanceof ApiRequestError && (requestError.code === "BACKUP_PASSWORD_REQUIRED" || requestError.code === "BACKUP_PASSWORD_INVALID");
      if (!passwordProblem && uploadRef.current) {
        // The server may have dropped the upload with the failure: the next attempt re-checks it.
        uploadRef.current = null;
      }
      if (isUnauthorizedError(requestError)) {
        onUnauthorized("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        return;
      }
      if (requestError instanceof ApiRequestError && (requestError.code === "BACKUP_PASSWORD_REQUIRED" || requestError.code === "BACKUP_PASSWORD_INVALID")) {
        setNeedsPassword(true);
        setError(requestError.code === "BACKUP_PASSWORD_REQUIRED" ? "Bản sao lưu này cần mật khẩu để xem nội dung." : "Mật khẩu không đúng hoặc tệp sao lưu đã bị thay đổi.");
      } else {
        setError(wikiErrorMessage(requestError, "Không thể kiểm tra tệp sao lưu."));
      }
    } finally {
      setBusy(false);
    }
  };

  const chooseFile = (nextFile: File | null) => {
    discardUpload();
    setFile(nextFile);
    setPreview(null);
    setNeedsPassword(false);
    setPassword("");
    setConfirming(false);
    setError(null);
    if (nextFile) {
      void inspect(nextFile, "");
    }
  };

  const executeRestore = async () => {
    if (!preview) {
      setError("Vui lòng kiểm tra tệp sao lưu trước khi khôi phục.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<BackupRestoreSummary>("/wiki/database/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ previewToken: preview.previewToken }),
        timeoutMs: LONG_OPERATION_TIMEOUT_MS,
      });
      onSuccess(result);
      onClose();
    } catch (requestError) {
      if (isUnauthorizedError(requestError)) {
        onUnauthorized("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        // Restore consumes the staged preview even when the apply fails. Force a
        // fresh inspect before retrying so the UI cannot reuse an expired token.
        setPreview(null);
        setError(wikiErrorMessage(requestError, "Không thể khôi phục bản sao lưu."));
        setConfirming(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const title = confirming ? "Xác nhận khôi phục" : preview ? "Kiểm tra bản sao lưu" : needsPassword ? "Nhập mật khẩu bản sao lưu" : "Khôi phục không gian làm việc";
  return (
    <AdminCommandModal
      eyebrow="Tệp · Dữ liệu"
      title={title}
      icon={confirming ? <WarningCircle size={22} weight="duotone" /> : <FolderOpen size={22} weight="duotone" />}
      busy={busy}
      onClose={onClose}
      closeLabel="Đóng khôi phục"
      className="wiki-admin-backup-command-modal wiki-admin-workspace-backup-modal"
      page={page}
    >
      {confirming && preview ? (
        <>
          <div className="wiki-audit-terminal wiki-backup-terminal wiki-restore-terminal" aria-label="Trạng thái xác nhận khôi phục">
            <div className="wiki-audit-terminal-bar" aria-hidden="true"><span /><span /><span /><code>restore://confirm</code></div>
            <div className="wiki-backup-terminal-command">
              <span className="wiki-audit-terminal-command-prompt" aria-hidden="true">$</span>
              <code>restore apply --scope workspace --confirm</code>
              <span className="wiki-audit-terminal-command-status is-paused">ĐANG CHỜ</span>
            </div>
            <div className="wiki-restore-terminal-output">
              <div className="wiki-backup-danger-note">
                <WarningCircle size={22} weight="duotone" aria-hidden="true" />
                <div>
                  <strong>Thao tác này sẽ thay thế toàn bộ không gian làm việc hiện tại.</strong>
                  <span>Toàn bộ thư mục và tệp hiện tại sẽ được thay bằng nội dung trong bản sao lưu. Tài khoản, phiên đăng nhập và OTP hiện tại vẫn được giữ nguyên.</span>
                </div>
              </div>
              <div className="wiki-backup-before-after">
                <div><small>Hiện tại</small><strong>{currentData.categories.length} thư mục · {currentData.flows.length + currentData.documents.length} tệp</strong></div>
                <div><small>Sau khôi phục</small><strong>{preview.counts.categories} thư mục · {preview.counts.flows + preview.counts.documents} tệp</strong></div>
              </div>
            </div>
          </div>
          {error ? <p className="wiki-form-error" role="alert">{error}</p> : null}
          <div className="wiki-admin-command-actions">
            <button className="wiki-secondary-button" type="button" onClick={() => setConfirming(false)} disabled={busy}><ArrowLeft size={18} aria-hidden="true" /> Quay lại</button>
            <button className="wiki-primary-button wiki-confirm-modal-danger-button" type="button" onClick={() => void executeRestore()} disabled={busy}>
              {busy ? <SpinnerGap className="wiki-spin" size={18} aria-hidden="true" /> : <CheckCircle size={18} weight="duotone" aria-hidden="true" />}
              {busy ? "Đang khôi phục..." : "Khôi phục và thay thế"}
            </button>
          </div>
        </>
      ) : (
        <>
          {!preview ? (
            <>
              <p className="wiki-admin-command-description">
                {needsPassword
                  ? "Bản sao lưu này được bảo vệ bằng mật khẩu. Nhập mật khẩu để kiểm tra nội dung trước khi xác nhận khôi phục toàn bộ không gian làm việc."
                  : "Chọn tệp sao lưu để kiểm tra. Tệp chỉ được lưu tạm trên server trong lúc kiểm tra và sẽ bị xoá sau mỗi lần kiểm tra. Không gian làm việc hiện tại chỉ bị thay thế sau khi bạn xác nhận khôi phục toàn bộ."}
              </p>
              <div className="wiki-audit-terminal wiki-backup-terminal wiki-restore-terminal" aria-label="Chọn tệp để kiểm tra khôi phục">
                <div className="wiki-audit-terminal-bar" aria-hidden="true"><span /><span /><span /><code>restore://workspace</code></div>
                <div className="wiki-backup-terminal-command">
                  <span className="wiki-audit-terminal-command-prompt" aria-hidden="true">$</span>
                  <code>restore inspect --scope workspace --stream</code>
                  <span className={`wiki-audit-terminal-command-status${busy ? " is-paused" : " is-live"}`}>
                    {busy ? "ĐANG CHẠY" : needsPassword ? "CẦN MẬT KHẨU" : file ? "SẴN SÀNG" : "ĐANG CHỜ"}
                  </span>
                </div>
                <div className="wiki-backup-terminal-output">
                  <label className="wiki-admin-backup-file wiki-backup-restore-file">
                    <input ref={fileInputRef} type="file" accept=".tar,.tar.gz.enc,.enc,.tar.gz,.tgz,.gz,application/gzip,application/x-tar,application/octet-stream" onChange={(event) => chooseFile(event.target.files?.[0] ?? null)} disabled={busy} />
                    <UploadSimple size={20} aria-hidden="true" />
                    <span>{file ? file.name : "Chọn tệp sao lưu .tar, .tar.gz hoặc .tar.gz.enc"}</span>
                  </label>
                  {file && (needsPassword || password) ? (
                    <label className="wiki-field wiki-backup-restore-password">
                      <span><LockKey size={17} weight="duotone" aria-hidden="true" /> Mật khẩu bản sao lưu</span>
                      <input
                        type="password"
                        autoComplete="off"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && password && !busy) {
                            event.preventDefault();
                            void inspect(file);
                          }
                        }}
                        disabled={busy}
                        placeholder={`Tối thiểu ${BACKUP_PASSWORD_MIN_LENGTH} ký tự`}
                      />
                    </label>
                  ) : null}
                  {transfer ? <UploadTransferProgress fileName={transfer.fileName} progress={transfer.progress} onCancel={cancelUpload} /> : null}
                </div>
              </div>
              {error ? <p className="wiki-form-error" role="alert">{error}</p> : null}
              <div className="wiki-admin-command-actions">
                <button className="wiki-secondary-button" type="button" onClick={onClose} disabled={busy}>Huỷ</button>
                <button className="wiki-primary-button" type="button" onClick={() => void inspect()} disabled={busy || !file}>
                  {busy ? <SpinnerGap className="wiki-spin" size={18} aria-hidden="true" /> : <CheckCircle size={18} weight="duotone" aria-hidden="true" />}
                  {busy ? "Đang kiểm tra..." : needsPassword ? "Kiểm tra mật khẩu" : "Kiểm tra lại"}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="wiki-admin-command-description">Bản sao lưu đã được kiểm tra. Khôi phục sẽ luôn thay thế toàn bộ không gian làm việc bằng thư mục và tệp trong tệp này.</p>
              <div className="wiki-audit-terminal wiki-backup-terminal wiki-restore-terminal" aria-label="Kết quả kiểm tra bản sao lưu">
                <div className="wiki-audit-terminal-bar" aria-hidden="true"><span /><span /><span /><code>restore://inspect</code></div>
                <div className="wiki-backup-terminal-command">
                  <span className="wiki-audit-terminal-command-prompt" aria-hidden="true">$</span>
                  <code>restore inspect --scope workspace</code>
                  <span className="wiki-audit-terminal-command-status is-live">SẴN SÀNG</span>
                </div>
                <div className="wiki-restore-terminal-output">
                  <div className="wiki-backup-tree-summary">
                    <strong>{file?.name}</strong>
                    <span>{preview.counts.categories} thư mục · {preview.counts.flows + preview.counts.documents} tệp · toàn bộ không gian làm việc · Hết hạn {formatExpiry(preview.expiresAt)}</span>
                  </div>
                </div>
              </div>
              {error ? <p className="wiki-form-error" role="alert">{error}</p> : null}
              <div className="wiki-admin-command-actions">
                <button className="wiki-secondary-button" type="button" onClick={() => setConfirming(false)} disabled={busy}>Huỷ</button>
                <button className="wiki-primary-button wiki-confirm-modal-danger-button" type="button" onClick={() => setConfirming(true)} disabled={busy || preview.counts.categories + preview.counts.flows + preview.counts.documents === 0}>
                  <WarningCircle size={18} weight="duotone" aria-hidden="true" /> Xác nhận khôi phục
                </button>
              </div>
            </>
          )}
        </>
      )}
    </AdminCommandModal>
  );
}

function formatExpiry(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "sắp hết hạn" : date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}
