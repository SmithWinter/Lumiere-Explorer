import { ArrowLeft, Blueprint, BookOpenText, DownloadSimple, FileText, FolderOpen, Lock, LockOpen, SpinnerGap } from "@phosphor-icons/react";

import type { WikiApiData } from "@/lib/wiki-types";
import type { BackupExportForm } from "../hooks/use-backup-export-form";
import { BACKUP_PASSWORD_MIN_LENGTH, MAX_BACKUP_FILE_NAME_LENGTH } from "@/lib/wiki-validation";

type BackupDetailsStepProps = {
  form: BackupExportForm;
  data: WikiApiData;
  workspaceBusy: boolean;
  onClose: () => void;
};

export function BackupDetailsStep({ form, data, workspaceBusy }: BackupDetailsStepProps) {
  const { setStep, backupName, setBackupName, usePassword, setUsePassword, password, setPassword, passwordConfirmation, setPasswordConfirmation, error, setError, previewFileName, executeExport } = form;

  return (
    <>
      <p className="wiki-admin-command-description">
        Đặt tên cho tệp, sau đó chọn có bảo vệ bằng mật khẩu hay không trước khi tải xuống.
      </p>
      <div className="wiki-audit-terminal wiki-backup-terminal wiki-backup-details-terminal" aria-label="Đặt tên và bảo vệ bản sao lưu">
        <div className="wiki-audit-terminal-bar" aria-hidden="true"><span /><span /><span /><code>backup://prepare</code></div>
        <div className="wiki-backup-terminal-command">
          <span className="wiki-audit-terminal-command-prompt" aria-hidden="true">$</span>
          <code>backup prepare --scope workspace</code>
          <span className={`wiki-audit-terminal-command-status${workspaceBusy ? " is-paused" : " is-live"}`}>{workspaceBusy ? "ĐANG CHẠY" : "SẴN SÀNG"}</span>
        </div>
        <div className="wiki-backup-terminal-output">
          <label className="wiki-field wiki-backup-file-name-field">
            <span>Tên tệp bản sao lưu</span>
            <input
              type="text"
              value={backupName}
              onChange={(event) => { setBackupName(event.target.value); setError(null); }}
              maxLength={MAX_BACKUP_FILE_NAME_LENGTH}
              autoComplete="off"
              spellCheck={false}
              disabled={workspaceBusy}
              required
            />
            <small>Phần mở rộng .tar.gz hoặc .tar.gz.enc sẽ được thêm tự động.</small>
          </label>
          <div className="wiki-backup-file-name-preview" aria-live="polite">
            <FileText size={20} weight="duotone" aria-hidden="true" />
            <span>{previewFileName}</span>
          </div>
          <div className="wiki-backup-confirm-summary" aria-label="Tóm tắt bản sao lưu">
            <div className="wiki-backup-confirm-stat">
              <FolderOpen size={22} weight="duotone" aria-hidden="true" />
              <span className="wiki-backup-confirm-stat-copy">
                <strong>{data.categories.length}</strong>
                <span>Thư mục</span>
              </span>
            </div>
            <div className="wiki-backup-confirm-stat">
              <BookOpenText size={22} weight="duotone" aria-hidden="true" />
              <span className="wiki-backup-confirm-stat-copy">
                <strong>{data.documents.length}</strong>
                <span>Tài liệu</span>
              </span>
            </div>
            <div className="wiki-backup-confirm-stat">
              <Blueprint size={22} weight="duotone" aria-hidden="true" />
              <span className="wiki-backup-confirm-stat-copy">
                <strong>{data.flows.length}</strong>
                <span>Archify</span>
              </span>
            </div>
            <div className="wiki-backup-confirm-stat">
              {usePassword ? <Lock size={22} weight="duotone" aria-hidden="true" /> : <LockOpen size={22} weight="duotone" aria-hidden="true" />}
              <span className="wiki-backup-confirm-stat-copy">
                <strong>{usePassword ? "Đã bật" : "Tắt"}</strong>
                <span>Mật khẩu</span>
              </span>
            </div>
          </div>
          <div className="wiki-backup-password-section">
            <label className="wiki-backup-password-toggle">
              <input type="checkbox" checked={usePassword} onChange={(event) => { setUsePassword(event.target.checked); setError(null); }} disabled={workspaceBusy} />
              {usePassword ? <Lock size={18} weight="duotone" aria-hidden="true" /> : <LockOpen size={18} weight="duotone" aria-hidden="true" />}
              <span>Bảo vệ bản sao lưu bằng mật khẩu</span>
            </label>
            {usePassword ? (
              <div className="wiki-backup-password-fields">
                <label className="wiki-field">
                  <span>Mật khẩu</span>
                  <input type="password" autoComplete="new-password" value={password} onChange={(event) => { setPassword(event.target.value); setError(null); }} disabled={workspaceBusy} />
                </label>
                <label className="wiki-field">
                  <span>Nhập lại mật khẩu</span>
                  <input type="password" autoComplete="new-password" value={passwordConfirmation} onChange={(event) => { setPasswordConfirmation(event.target.value); setError(null); }} disabled={workspaceBusy} />
                </label>
                <p className="wiki-form-hint">Mật khẩu dài tối thiểu {BACKUP_PASSWORD_MIN_LENGTH} ký tự và không được lưu trên server.</p>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {error ? <p className="wiki-form-error" role="alert">{error}</p> : null}
      <div className="wiki-admin-command-actions">
        <button className="wiki-secondary-button" type="button" onClick={() => { setStep("contents"); setError(null); }} disabled={workspaceBusy}>
          <ArrowLeft size={18} aria-hidden="true" /> Quay lại
        </button>
        <button className="wiki-primary-button" type="button" onClick={() => void executeExport()} disabled={workspaceBusy}>
          {workspaceBusy ? <SpinnerGap className="wiki-spin" size={18} aria-hidden="true" /> : <DownloadSimple size={18} aria-hidden="true" />}
          {workspaceBusy ? "Đang chuẩn bị..." : "Tải bản sao lưu"}
        </button>
      </div>
    </>
  );
}
