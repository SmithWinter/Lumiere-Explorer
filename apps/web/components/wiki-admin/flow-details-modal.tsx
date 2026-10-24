"use client";

import {
  ArrowClockwise,
  ArrowUpRight,
  CheckCircle,
  ClipboardText,
  DownloadSimple,
  SpinnerGap,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type RefObject } from "react";
import { createPortal } from "react-dom";

import { FlowPlayer } from "@/components/wiki-admin/flow-player";
import { CategorySelect } from "@/components/wiki-admin/category-select";
import { UploadTransferProgress } from "@/components/wiki-admin/upload-transfer-progress";
import { apiUrl } from "@/lib/wiki-api";
import { categoryLabel, getCategoryPath, LUMIERE_ROOT_CATEGORY_LABEL } from "@/lib/wiki-formatters";
import type { UploadedFlow, WikiCategory } from "@/lib/wiki-types";
import type { UploadProgress } from "@/lib/wiki-upload";
import { usePortalTarget } from "@/lib/wiki-portal-target";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";

export type FlowDetailsUpdate = {
  title: string;
  categoryId: string | null;
};

type FlowDetailsModalProps = {
  flow: UploadedFlow;
  categories: WikiCategory[];
  workspaceBusy: boolean;
  replacementFile: File | null;
  replacementInputRef: RefObject<HTMLInputElement | null>;
  replacementTransfer?: { fileName: string; progress: UploadProgress } | null;
  onCancelReplacementTransfer?: () => void;
  onClose: () => void;
  onSaveDetails: (details: FlowDetailsUpdate) => void | Promise<void>;
  onReplacementFileChange: (file: File | null) => void;
  onUpdate: () => void | Promise<void>;
  onOpenAudit?: () => void;
};

const FLOW_MODAL_CLOSE_DURATION_MS = 360;

export function FlowDetailsModal({
  flow,
  categories,
  workspaceBusy,
  replacementFile,
  replacementInputRef,
  replacementTransfer = null,
  onCancelReplacementTransfer,
  onClose,
  onSaveDetails,
  onReplacementFileChange,
  onUpdate,
  onOpenAudit,
}: FlowDetailsModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const isClosingRef = useRef(false);
  const [isClosing, setIsClosing] = useState(false);
  const portalTarget = usePortalTarget();
  const [title, setTitle] = useState(flow.title);
  const [categoryId, setCategoryId] = useState(flow.categoryId);
  const clearSelection = useWikiWorkspaceStore((state) => state.clearSelection);
  const categoryOptions = useMemo(() => [
    { value: "", label: LUMIERE_ROOT_CATEGORY_LABEL },
    ...categories.map((category) => ({
      value: category.id,
      label: categoryLabel(categories, category.id),
      pathLabel: getCategoryPath(categories, category.id).map((item) => item.label).join(" / "),
    })),
  ], [categories]);
  const isReady = flow.extractionStatus === "ready" && Boolean(flow.entrypointFile);
  const previewRevision = `${flow.uploadedAt}:${flow.extractedAt ?? ""}`;
  const previewSrc = isReady
    ? `${apiUrl(`/wiki/flows/${encodeURIComponent(flow.id)}/view`)}?revision=${encodeURIComponent(previewRevision)}`
    : undefined;

  // Another file, or details saved elsewhere, restarts the form; adjusted while rendering, not in an effect.
  const flowKey = `${flow.id}\u0000${flow.title}\u0000${flow.categoryId ?? ""}`;
  const [formFlowKey, setFormFlowKey] = useState(flowKey);
  if (formFlowKey !== flowKey) {
    setFormFlowKey(flowKey);
    setTitle(flow.title);
    setCategoryId(flow.categoryId);
  }

  const handleDetailsSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void onSaveDetails({ title, categoryId: categoryId || null });
  };

  const requestClose = useCallback(() => {
    if (isClosingRef.current) {
      return;
    }

    isClosingRef.current = true;
    setIsClosing(true);
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      onClose();
    }, prefersReducedMotion ? 0 : FLOW_MODAL_CLOSE_DURATION_MS);
  }, [onClose]);

  useEffect(() => {
    clearSelection();
  }, [clearSelection]);

  useEffect(() => {
    if (!portalTarget) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        requestClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, [portalTarget, requestClose]);

  const handleBackdropMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      requestClose();
    }
  };

  if (!portalTarget) {
    return null;
  }

  return createPortal(
    <div
      className={`wiki-admin-flow-modal-backdrop${isClosing ? " is-closing" : ""}`}
      role="presentation"
      onMouseDown={handleBackdropMouseDown}
    >
      <section
        className={`wiki-admin-flow-modal${isClosing ? " is-closing" : ""}`}
        id="admin-flow-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-flow-modal-title"
      >
        <header className="wiki-admin-flow-modal-header">
          <div>
            <p className="wiki-eyebrow">Quản lý tệp</p>
            <h2 id="admin-flow-modal-title">Thông tin tệp</h2>
          </div>
          <div className="wiki-admin-flow-modal-header-actions">
            {onOpenAudit ? (
              <button
                className="wiki-secondary-button wiki-admin-history-button"
                type="button"
                disabled={workspaceBusy}
                onClick={onOpenAudit}
              >
                <ClipboardText size={18} weight="duotone" aria-hidden="true" />
                Nhật ký
              </button>
            ) : null}
            <button
              ref={closeButtonRef}
              className="wiki-admin-flow-modal-close"
              type="button"
            aria-label="Đóng thông tin tệp"
              onClick={requestClose}
            >
              <X size={24} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="wiki-admin-flow-modal-grid">
          <div className="wiki-admin-flow-player-column">
            <FlowPlayer
              key={previewRevision}
              ariaLabel={`Bản xem trước Archify của ${flow.title}`}
              title={`${flow.title} - bản xem trước Archify`}
              toolbarLabel="Bản xem trước Archify"
              entrypointLabel={flow.entrypointFile ?? "Chưa có tệp HTML"}
              src={previewSrc}
              emptyState={{
                title: flow.extractionStatus === "failed" ? "Chưa thể tạo bản xem trước" : "Tệp đang được xử lý",
                description: flow.extractionStatus === "failed" ? "Hãy kiểm tra và giải nén lại gói Archify." : "Bản xem trước sẽ xuất hiện sau khi giải nén hoàn tất.",
              }}
            />

            <div className="wiki-admin-flow-modal-actions">
              <Link
                className="wiki-secondary-button"
                href={`/flows/uploaded/?flow=${encodeURIComponent(flow.id)}`}
                target="_blank"
                rel="noreferrer"
              >
                <ArrowUpRight size={22} weight="duotone" aria-hidden="true" />
                <span>Xem toàn màn hình</span>
              </Link>
              <a
                className="wiki-secondary-button"
                href={apiUrl(`/wiki/flows/${encodeURIComponent(flow.id)}/download`)}
              >
                <DownloadSimple size={22} weight="duotone" aria-hidden="true" />
                <span>Tải gói gốc</span>
              </a>
            </div>
          </div>

          <div className="wiki-admin-flow-modal-details">
            <div className="wiki-admin-flow-edit-heading">
              <strong>Chỉnh sửa thông tin</strong>
              <p>Thay đổi tên hoặc thư mục lưu của tệp. Thông tin chỉ được lưu khi bạn bấm nút bên dưới.</p>
            </div>

            <form className="wiki-admin-flow-edit-form" onSubmit={handleDetailsSubmit}>
              <label className="wiki-field">
                <span>Tên tệp</span>
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={120}
                  disabled={workspaceBusy}
                  required
                />
              </label>

              <div className="wiki-field">
                  <span>Lưu vào thư mục</span>
                <CategorySelect
                  value={categoryId ?? ""}
                  options={categoryOptions}
                  onChange={setCategoryId}
                  ariaLabel="Chọn thư mục cho tệp"
                  placeholder={LUMIERE_ROOT_CATEGORY_LABEL}
                  searchable
                  disabled={workspaceBusy}
                />
              </div>

              <button className="wiki-primary-button wiki-admin-flow-save" type="submit" disabled={workspaceBusy}>
                {workspaceBusy ? <SpinnerGap className="wiki-spin" size={21} /> : <CheckCircle size={21} weight="duotone" />}
                Lưu thông tin tệp
              </button>
            </form>

            <div className="wiki-admin-preview-update">
              <div className="wiki-admin-preview-update-heading">
                <strong>Ghi đè tệp</strong>
                <p id="admin-flow-update-help">Chọn tệp .archify mới để thay thế nội dung hiện tại. Hãy tạo bản sao lưu toàn bộ không gian làm việc trước các thay đổi lớn nếu cần điểm khôi phục.</p>
              </div>
              <label className="wiki-admin-replace-file">
                <input
                  ref={replacementInputRef}
                  className="sr-only"
                  type="file"
                  accept=".archify"
                  disabled={workspaceBusy}
                  aria-describedby="admin-flow-update-help"
                  onChange={(event) => onReplacementFileChange(event.target.files?.[0] ?? null)}
                />
                <UploadSimple size={24} weight="duotone" aria-hidden="true" />
                <span>{replacementFile?.name ?? "Chọn .archify để ghi đè tệp"}</span>
              </label>
              <button
                className="wiki-primary-button wiki-admin-update"
                type="button"
                disabled={workspaceBusy || !replacementFile}
                onClick={() => void onUpdate()}
              >
                {workspaceBusy ? <SpinnerGap className="wiki-spin" size={24} /> : <ArrowClockwise size={24} weight="duotone" />}
                Ghi đè bằng .archify mới
              </button>
              {replacementTransfer && onCancelReplacementTransfer ? (
                <UploadTransferProgress fileName={replacementTransfer.fileName} progress={replacementTransfer.progress} onCancel={onCancelReplacementTransfer} />
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </div>,
    portalTarget,
  );
}
