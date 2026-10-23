import { CheckCircle } from "@phosphor-icons/react";

import type { WikiApiData } from "@/lib/wiki-types";
import type { BackupExportForm } from "../hooks/use-backup-export-form";
import { backupContentIcon } from "../lib/backup-content-icon";
import { BACKUP_CONTENT_PAGE_SIZE } from "../constants";

type BackupContentsStepProps = {
  form: BackupExportForm;
  data: WikiApiData;
  workspaceBusy: boolean;
  onClose: () => void;
};

export function BackupContentsStep({ form, workspaceBusy, onClose }: BackupContentsStepProps) {
  const { error, contentRows, visibleRowCount, setVisibleRowCount, contentCount, visibleContentRows, goToDetails } = form;

  return (
    <>
      <p className="wiki-admin-command-description">
        Kiểm tra các thư mục và tệp thật sẽ được đóng gói trong bản sao lưu toàn bộ không gian làm việc.
      </p>
      <div className="wiki-audit-terminal wiki-backup-terminal" aria-label="Nội dung trong tệp sao lưu">
        <div className="wiki-audit-terminal-bar" aria-hidden="true"><span /><span /><span /><code>backup://workspace</code></div>
        <div className="wiki-backup-terminal-command">
          <span className="wiki-audit-terminal-command-prompt" aria-hidden="true">$</span>
          <code>backup inspect --scope workspace --stream</code>
          <span className="wiki-audit-terminal-command-status is-live">{contentCount} mục</span>
        </div>
        <div className="wiki-audit-terminal-scroll wiki-backup-contents-list" role="list">
          {visibleContentRows.map((row) => (
            <div
              className={`wiki-backup-content-row is-${row.kind}`}
              key={row.id}
              role="listitem"
              style={{ paddingLeft: `${12 + row.depth * 22}px` }}
            >
              <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
              {backupContentIcon(row)}
              <span className="wiki-backup-content-copy">
                <strong>{row.label}</strong>
                <small>{row.detail}</small>
              </span>
            </div>
          ))}
          {contentRows.length === 1 ? <p className="wiki-backup-contents-empty">Không gian làm việc hiện chưa có thư mục hoặc tệp.</p> : null}
          {visibleRowCount < contentRows.length ? (
            <button
              className="wiki-audit-terminal-load-more"
              type="button"
              onClick={() => setVisibleRowCount((current) => Math.min(current + BACKUP_CONTENT_PAGE_SIZE, contentRows.length))}
            >
              <span>↓ Tải thêm nội dung</span>
              <span>{Math.min(BACKUP_CONTENT_PAGE_SIZE, contentRows.length - visibleRowCount)} dòng · còn {contentRows.length - visibleRowCount}</span>
            </button>
          ) : null}
        </div>
      </div>
      <p className="wiki-form-hint wiki-backup-exclusion-note">Không bao gồm tài khoản, phiên đăng nhập, mã OTP hoặc nhật ký hệ thống.</p>
      {error ? <p className="wiki-form-error" role="alert">{error}</p> : null}
      <div className="wiki-admin-command-actions">
        <button className="wiki-secondary-button" type="button" onClick={onClose} disabled={workspaceBusy}>Huỷ</button>
        <button className="wiki-primary-button" type="button" onClick={goToDetails} disabled={workspaceBusy}>
          <CheckCircle size={18} weight="duotone" aria-hidden="true" /> Tiếp tục
        </button>
      </div>
    </>
  );
}
