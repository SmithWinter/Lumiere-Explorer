"use client";

import {
  ArrowLeft,
  ArrowClockwise,
  Blueprint,
  CheckCircle,
  Eye,
  SpinnerGap,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState, type DragEvent as ReactDragEvent, type FormEvent } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { FlowPlayer } from "@/components/wiki-admin/flow-player";
import { UploadActivityMeter } from "@/components/wiki-admin/upload-activity-meter";
import { archifyUploadErrorMessage, ARCHIFY_ZIP_ONLY_MESSAGE } from "@/lib/wiki-errors";
import { formatBytes } from "@/lib/wiki-formatters";
import { flowUploadValidationMessage } from "@/lib/wiki-validation";
import type { FlowUploadInspection, UploadedFlow } from "@/lib/wiki-types";

type UploadInspectionState =
  | {
      status: "valid";
      message: string;
      result: FlowUploadInspection;
    }
  | {
      status: "invalid";
      message: string;
    };

export type UploadFlowDetails = {
  title: string;
  categoryId: string | null;
  file: File;
};

type UploadFlowCommandModalProps = {
  initialCategoryId: string | null;
  initialFile: File | null;
  destinationLabel: string;
  workspaceBusy: boolean;
  onClose: () => void;
  onInspect: (file: File) => Promise<FlowUploadInspection | null>;
  onSubmit: (details: UploadFlowDetails) => Promise<UploadedFlow | null>;
  onCompleted: (flow: UploadedFlow) => void;
};

function titleFromFile(file: File | null) {
  if (!file) {
    return "";
  }
  return file.name.replace(/\.[^.]+$/, "").trim() || file.name;
}

export function UploadFlowCommandModal({
  initialCategoryId,
  initialFile,
  destinationLabel,
  workspaceBusy,
  onClose,
  onInspect,
  onSubmit,
  onCompleted,
}: UploadFlowCommandModalProps) {
  const [title, setTitle] = useState(() => titleFromFile(initialFile));
  const [categoryId, setCategoryId] = useState<string | null>(initialCategoryId);
  const [file, setFile] = useState<File | null>(initialFile);
  const [inspection, setInspection] = useState<UploadInspectionState | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isFileDragActive, setIsFileDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewBackButtonRef = useRef<HTMLButtonElement>(null);
  const inspectionRequestRef = useRef(0);
  const onInspectRef = useRef(onInspect);
  onInspectRef.current = onInspect;

  useEffect(() => {
    setCategoryId(initialCategoryId);
  }, [initialCategoryId]);

  const inspectFile = useCallback(async (nextFile: File) => {
    const requestId = ++inspectionRequestRef.current;
    const fileError = flowUploadValidationMessage(nextFile);
    setFile(nextFile);
    setInspection(null);
    if (fileError) {
      setInspection({ status: "invalid", message: fileError });
      return;
    }

    setIsInspecting(true);
    let result: FlowUploadInspection | null;
    try {
      result = await onInspectRef.current(nextFile);
    } catch (error) {
      if (requestId !== inspectionRequestRef.current) {
        return;
      }
      setInspection({
        status: "invalid",
        message: archifyUploadErrorMessage(error, "Không thể kiểm tra gói .archify. Hãy thử lại."),
      });
      setIsInspecting(false);
      return;
    }
    if (requestId !== inspectionRequestRef.current) {
      return;
    }
    if (result) {
      setInspection({
        status: "valid",
        message: "Chỉ kiểm tra tạm thời; chưa tạo hoặc lưu tệp.",
        result,
      });
      setIsPreviewOpen(true);
    } else {
      setInspection({
        status: "invalid",
        message: ARCHIFY_ZIP_ONLY_MESSAGE,
      });
    }
    setIsInspecting(false);
  }, []);

  useEffect(() => {
    if (initialFile) {
      void inspectFile(initialFile);
    }
  }, [initialFile, inspectFile]);

  const previewInspection = inspection?.status === "valid" ? inspection.result : undefined;
  const previewReady = Boolean(file && previewInspection && isPreviewOpen);
  const packageTitle = title.trim() || previewInspection?.archifyTitle || "Gói Archify";

  useEffect(() => {
    if (previewReady) {
      previewBackButtonRef.current?.focus();
    }
  }, [previewReady]);

  const handleFileChange = (nextFile: File | null) => {
    inspectionRequestRef.current += 1;
    setFile(nextFile);
    setInspection(null);
    setIsInspecting(false);
    setIsPreviewOpen(false);
    if (nextFile) {
      if (!title.trim()) {
        setTitle(titleFromFile(nextFile));
      }
      void inspectFile(nextFile);
    }
  };

  const handleFileDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsFileDragActive(true);
  };

  const handleFileDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsFileDragActive(false);
    handleFileChange(event.dataTransfer.files.item(0));
  };

  const clearFile = () => {
    inspectionRequestRef.current += 1;
    setFile(null);
    setInspection(null);
    setIsInspecting(false);
    setIsPreviewOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const submit = async () => {
    if (!file || inspection?.status !== "valid") {
      return;
    }

    const result = await onSubmit({ title, categoryId, file });
    if (!result) {
      return;
    }

    setIsPreviewOpen(false);
    setFile(null);
    setInspection(null);
    setTitle("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    onCompleted(result);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submit();
  };

  return (
    <AdminCommandModal
      eyebrow={previewReady ? "Finder · Kiểm tra trước khi tải" : "Finder · Tải lên"}
      title={previewReady ? "Xem trước gói" : "Tải tệp lên"}
      icon={previewReady ? <Eye size={22} weight="duotone" /> : <UploadSimple size={22} weight="duotone" />}
      busy={workspaceBusy || isInspecting}
      onClose={onClose}
      closeLabel={previewReady ? "Đóng xem trước gói" : "Đóng tải tệp lên"}
      className={`wiki-admin-upload-command-modal${previewReady ? " is-preview-step" : ""}`}
    >
      {previewReady && file && previewInspection ? (
        <div className="wiki-admin-flow-modal-grid wiki-admin-upload-inline-preview">
          <div className="wiki-admin-flow-player-column">
            <div className="wiki-admin-upload-preview-stepbar">
              <span className="wiki-file-badge">.ARCHIFY</span>
              <span>Kiểm tra gói trước khi lưu</span>
            </div>
            <FlowPlayer
              ariaLabel="Tóm tắt kiểm tra gói Archify"
              title={`${packageTitle} - bản xem trước Archify trước khi tải`}
              toolbarLabel="Kiểm tra gói Archify"
              entrypointLabel="Chưa lưu"
              srcDoc={previewInspection.previewHtml}
              frameClassName="wiki-admin-upload-preview-frame"
            />
            <div className="wiki-admin-upload-preview-step-actions">
              <button ref={previewBackButtonRef} className="wiki-secondary-button" type="button" disabled={workspaceBusy} onClick={() => setIsPreviewOpen(false)}>
                <ArrowLeft size={19} weight="duotone" /> Quay lại chỉnh sửa
              </button>
              <button className="wiki-primary-button wiki-admin-upload-preview-confirm" type="button" disabled={workspaceBusy} onClick={() => void submit()}>
                {workspaceBusy ? <SpinnerGap className="wiki-spin" size={22} /> : <UploadSimple size={22} weight="duotone" />}
                {workspaceBusy ? "Đang lưu tệp..." : "Xác nhận và tải .archify lên"}
              </button>
            </div>
            {workspaceBusy ? <UploadActivityMeter label="Đang lưu tệp..." detail="Đang tải và xử lý gói Archify." /> : null}
          </div>

          <div className="wiki-admin-flow-modal-details">
            <div className="wiki-admin-preview-file">
              <div className="wiki-admin-preview-file-icon"><Blueprint size={25} weight="duotone" aria-hidden="true" /></div>
              <div>
                <h3 title={packageTitle}>{packageTitle}</h3>
                <p>{file.name}</p>
              </div>
            </div>
            <div className="wiki-admin-preview-meta wiki-admin-preview-meta-with-category">
              <div className="wiki-admin-preview-meta-category">
                <span>Vị trí lưu</span>
                <strong>{destinationLabel}</strong>
              </div>
              <div><span>Trạng thái</span><strong>Gói Archify hợp lệ</strong></div>
              <div><span>Dung lượng gói</span><strong>{formatBytes(previewInspection.sizeBytes)}</strong></div>
              <div><span>Số tệp</span><strong>{previewInspection.fileCount}</strong></div>
              <div><span>Đã giải nén</span><strong>{formatBytes(previewInspection.extractedBytes)}</strong></div>
              <div><span>Tệp HTML chính</span><strong title={previewInspection.entrypointFile}>{previewInspection.entrypointFile}</strong></div>
            </div>
            <p className="wiki-admin-upload-preview-note">Bạn vẫn có thể quay lại để chỉnh thông tin. Chỉ khi bấm “Xác nhận và tải .archify lên”, gói mới được lưu và giải nén.</p>
          </div>
        </div>
      ) : (
        <>
          <p className="wiki-admin-command-description">Kiểm tra gói .archify/Archify trước khi lưu và giải nén. Chọn tệp chỉ tạo bản kiểm tra tạm thời.</p>
          <form className="wiki-admin-upload-layout wiki-admin-command-upload-form" onSubmit={handleSubmit} noValidate>
          <div className="wiki-admin-upload-fields">
            <label className="wiki-field">
              <span>Tên tệp</span>
              <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ví dụ: Quy trình webhook thanh toán" maxLength={120} required disabled={workspaceBusy} autoFocus />
            </label>
            <div className="wiki-field">
              <span>Vị trí lưu</span>
              <div className="wiki-admin-fixed-location" aria-label={"Tệp sẽ được lưu tại " + destinationLabel}>
                <strong>{destinationLabel}</strong>
                <small>Được lấy từ thư mục đang mở</small>
              </div>
            </div>
          </div>
          <div className="wiki-admin-upload-actions">
            <div className="wiki-admin-upload-actions-heading">
              <h3>Gói Archify</h3>
                <p>Chọn tệp .archify để kiểm tra trước khi lưu.</p>
            </div>
            <div
              className={`wiki-upload-file-card${isFileDragActive ? " is-dragging" : ""}${file ? " has-file" : ""}`}
              onDragOver={handleFileDragOver}
              onDragLeave={() => setIsFileDragActive(false)}
              onDrop={handleFileDrop}
              role="group"
              aria-label="Tệp .archify Archify"
            >
              <label className="wiki-dropzone wiki-admin-dropzone" htmlFor="archify-upload-file">
                <input id="archify-upload-file" ref={fileInputRef} type="file" accept=".archify" onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)} required />
                <Blueprint size={28} weight="duotone" aria-hidden="true" />
                <strong title={file?.name}>{file ? file.name : "Chọn hoặc thả tệp .archify"}</strong>
                <span>{file ? `${formatBytes(file.size)} · Nhấn để thay tệp` : "Tối đa 512 MB · Chỉ nhận tệp Archify"}</span>
              </label>
              {file ? (
                <button className="wiki-file-card-remove" type="button" onClick={clearFile} disabled={workspaceBusy || isInspecting}>
                  <X size={16} aria-hidden="true" />
                  Bỏ chọn
                </button>
              ) : null}
            </div>
            {isInspecting ? (
              <UploadActivityMeter label="Đang kiểm tra gói .archify..." detail="Chưa tạo hoặc lưu tệp." />
            ) : inspection ? (
              <div className={`wiki-admin-upload-inspection is-${inspection.status}`} aria-live="polite">
                <div className="wiki-admin-upload-inspection-status">
                  {inspection.status === "valid" ? <CheckCircle size={22} weight="duotone" /> : <Blueprint size={22} weight="duotone" />}
                  <span><strong>{inspection.status === "valid" ? "Gói Archify hợp lệ" : inspection.message === ARCHIFY_ZIP_ONLY_MESSAGE ? "Tệp .archify không đúng gói Archify" : "Không thể kiểm tra gói"}</strong><small>{inspection.message}</small></span>
                </div>
                {inspection.status === "valid" ? (
                  <div className="wiki-admin-upload-inspection-meta">
                    <span><small>Số tệp</small><strong>{inspection.result.fileCount}</strong></span>
                    <span><small>Sau giải nén</small><strong>{formatBytes(inspection.result.extractedBytes)}</strong></span>
                    <span><small>Tệp xem trước</small><strong title={inspection.result.entrypointFile}>{inspection.result.entrypointFile}</strong></span>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="wiki-admin-upload-inspection-empty">Sau khi chọn tệp, hệ thống sẽ kiểm tra cấu trúc ZIP của gói .archify và Archify ở chế độ tạm thời.</p>
            )}
            {file ? (
              <>
                <button className="wiki-secondary-button wiki-admin-upload-preview-open" type="button" onClick={() => setIsPreviewOpen(true)} disabled={workspaceBusy || isInspecting || inspection?.status !== "valid"}>
                  <Eye size={19} weight="duotone" /> Xem lại gói trước khi tải
                </button>
                <button className="wiki-secondary-button wiki-admin-upload-recheck" type="button" onClick={() => void inspectFile(file)} disabled={workspaceBusy || isInspecting || inspection?.status === "valid"}>
                  {isInspecting ? <SpinnerGap className="wiki-spin" size={17} /> : <ArrowClockwise size={17} />} Kiểm tra lại gói
                </button>
              </>
            ) : null}
            <button className="wiki-primary-button wiki-admin-submit" type="submit" disabled={workspaceBusy || isInspecting || !file || inspection?.status !== "valid"}>
              {workspaceBusy ? <SpinnerGap className="wiki-spin" size={18} /> : <UploadSimple size={18} />} Tải tệp .archify lên
            </button>
          </div>
          </form>
        </>
      )}
    </AdminCommandModal>
  );
}
