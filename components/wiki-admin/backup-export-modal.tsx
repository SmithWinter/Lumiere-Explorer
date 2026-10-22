"use client";

import {
  ArrowLeft,
  Blueprint,
  BookOpenText,
  CheckCircle,
  DownloadSimple,
  FilePdf,
  FileText,
  FolderOpen,
  Lock,
  LockOpen,
  SpinnerGap,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { formatBytes } from "@/lib/wiki-formatters";
import {
  BACKUP_PASSWORD_MIN_LENGTH,
  MAX_BACKUP_FILE_NAME_LENGTH,
} from "@/lib/wiki-validation";
import type { WikiApiData, WikiCategory } from "@/lib/wiki-types";

type BackupExportModalProps = {
  data: WikiApiData;
  workspaceBusy: boolean;
  onClose: () => void;
  onExport: (fileName: string, password: string | undefined) => Promise<boolean>;
  page?: boolean;
};

type BackupContentRow = {
  id: string;
  kind: "workspace" | "category" | "flow" | "document";
  label: string;
  detail: string;
  depth: number;
};

function categoryChildren(categories: WikiCategory[]) {
  const byParent = new Map<string | null, WikiCategory[]>();
  for (const category of categories) {
    const parentId = category.parentId && categories.some((item) => item.id === category.parentId)
      ? category.parentId
      : null;
    const siblings = byParent.get(parentId) ?? [];
    siblings.push(category);
    byParent.set(parentId, siblings);
  }
  return byParent;
}

function buildBackupContentRows(data: WikiApiData): BackupContentRow[] {
  const rows: BackupContentRow[] = [{
    id: "workspace",
    kind: "workspace",
    label: "Lumiere Explorer",
    detail: `${data.categories.length} thư mục · ${data.flows.length + data.documents.length} tệp`,
    depth: 0,
  }];
  const childrenByParent = categoryChildren(data.categories);
  const visitedCategories = new Set<string>();

  const addFiles = (categoryId: string | null, depth: number) => {
    for (const flow of data.flows.filter((item) => item.categoryId === categoryId)) {
      rows.push({
        id: `flow-${flow.id}`,
        kind: "flow",
        label: flow.title,
        detail: `Archify · ${flow.originalFileName} · ${formatBytes(flow.sizeBytes)}`,
        depth,
      });
    }
    for (const document of data.documents.filter((item) => item.categoryId === categoryId)) {
      rows.push({
        id: `document-${document.id}`,
        kind: "document",
        label: document.title,
        detail: `${document.documentType === "pdf" ? "PDF" : document.documentType === "image" ? "Hình ảnh" : "Markdown"} · ${document.originalFileName} · ${formatBytes(document.sizeBytes)}`,
        depth,
      });
    }
  };

  const addCategory = (category: WikiCategory, depth: number) => {
    if (visitedCategories.has(category.id)) {
      return;
    }
    visitedCategories.add(category.id);
    const children = childrenByParent.get(category.id) ?? [];
    const fileCount = data.flows.filter((item) => item.categoryId === category.id).length
      + data.documents.filter((item) => item.categoryId === category.id).length;
    rows.push({
      id: `category-${category.id}`,
      kind: "category",
      label: category.label,
      detail: `${children.length} thư mục con · ${fileCount} tệp trực tiếp`,
      depth,
    });
    for (const child of children) {
      addCategory(child, depth + 1);
    }
    addFiles(category.id, depth + 1);
  };

  for (const category of childrenByParent.get(null) ?? []) {
    addCategory(category, 1);
  }
  addFiles(null, 1);

  // Keep orphaned records visible rather than silently dropping real workspace data.
  for (const category of data.categories) {
    addCategory(category, 1);
  }
  const categoryIds = new Set(data.categories.map((category) => category.id));
  for (const flow of data.flows.filter((item) => item.categoryId !== null && !categoryIds.has(item.categoryId))) {
    rows.push({
      id: `orphan-flow-${flow.id}`,
      kind: "flow",
      label: flow.title,
      detail: `Archify · ${flow.originalFileName} · ${formatBytes(flow.sizeBytes)} · Thư mục không còn tồn tại`,
      depth: 1,
    });
  }
  for (const document of data.documents.filter((item) => item.categoryId !== null && !categoryIds.has(item.categoryId))) {
    rows.push({
      id: `orphan-document-${document.id}`,
      kind: "document",
      label: document.title,
      detail: `${document.documentType === "pdf" ? "PDF" : document.documentType === "image" ? "Hình ảnh" : "Markdown"} · ${document.originalFileName} · ${formatBytes(document.sizeBytes)} · Thư mục không còn tồn tại`,
      depth: 1,
    });
  }

  return rows;
}

function backupContentIcon(row: BackupContentRow) {
  if (row.kind === "workspace" || row.kind === "category") {
    return <FolderOpen size={20} weight="duotone" aria-hidden="true" />;
  }
  if (row.kind === "flow") {
    return <Blueprint size={20} weight="duotone" aria-hidden="true" />;
  }
  return row.detail.startsWith("PDF")
    ? <FilePdf size={20} weight="duotone" aria-hidden="true" />
    : <FileText size={20} weight="duotone" aria-hidden="true" />;
}

function removeBackupExtension(value: string) {
  return value.trim().replace(/\.(?:tar\.gz\.enc|tar\.gz|tgz|tar|gz)$/i, "");
}

const BACKUP_CONTENT_PAGE_SIZE = 60;

export function BackupExportModal({ data, workspaceBusy, onClose, onExport, page = false }: BackupExportModalProps) {
  const [step, setStep] = useState<"contents" | "details">("contents");
  const [backupName, setBackupName] = useState("Lumiere Explorer");
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const contentRows = useMemo(() => buildBackupContentRows(data), [data]);
  const [visibleRowCount, setVisibleRowCount] = useState(BACKUP_CONTENT_PAGE_SIZE);
  const contentCount = data.categories.length + data.flows.length + data.documents.length;
  const previewBaseName = removeBackupExtension(backupName) || "Lumiere Explorer";
  const previewFileName = `${previewBaseName}.tar.gz${usePassword ? ".enc" : ""}`;
  const visibleContentRows = contentRows.slice(0, visibleRowCount);

  useEffect(() => {
    setVisibleRowCount(BACKUP_CONTENT_PAGE_SIZE);
  }, [contentRows]);

  const goToDetails = () => {
    setError(null);
    setStep("details");
  };

  const executeExport = async () => {
    const normalizedName = removeBackupExtension(backupName);
    if (!normalizedName) {
      setError("Vui lòng nhập tên cho tệp bản sao lưu.");
      return;
    }
    if (usePassword) {
      if (password.length < BACKUP_PASSWORD_MIN_LENGTH) {
        setError(`Mật khẩu phải có ít nhất ${BACKUP_PASSWORD_MIN_LENGTH} ký tự.`);
        return;
      }
      if (password !== passwordConfirmation) {
        setError("Mật khẩu xác nhận không khớp.");
        return;
      }
    }
    setError(null);
    const completed = await onExport(normalizedName, usePassword ? password : undefined);
    if (completed) {
      setPassword("");
      setPasswordConfirmation("");
      onClose();
    }
  };

  return (
    <AdminCommandModal
      eyebrow="Tệp · Dữ liệu"
      title={step === "contents" ? "Nội dung bản sao lưu" : "Đặt tên và bảo vệ"}
      icon={<FolderOpen size={22} weight="duotone" />}
      busy={workspaceBusy}
      onClose={onClose}
      closeLabel="Đóng sao lưu"
      className="wiki-admin-backup-command-modal wiki-admin-workspace-backup-modal"
      page={page}
    >
      {step === "contents" ? (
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
      ) : (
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
      )}
    </AdminCommandModal>
  );
}
