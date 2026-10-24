"use client";

import { CheckCircle, ClipboardText, FilePdf, FileText } from "@phosphor-icons/react";
import { useMemo, useState } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";
import { CategorySelect } from "@/components/wiki-admin/category-select";
import { categoryLabel, getCategoryPath, LUMIERE_ROOT_CATEGORY_LABEL } from "@/lib/wiki-formatters";
import type { WikiCategory, WikiDocument } from "@/lib/wiki-types";

export type DocumentCommandDetails = {
  title: string;
  categoryId: string | null;
};

type DocumentCommandModalProps = {
  document: WikiDocument;
  categories: WikiCategory[];
  workspaceBusy: boolean;
  onClose: () => void;
  onSave: (details: DocumentCommandDetails) => void;
  onOpenAudit: () => void;
};

export function DocumentCommandModal({
  document,
  categories,
  workspaceBusy,
  onClose,
  onSave,
  onOpenAudit,
}: DocumentCommandModalProps) {
  const [title, setTitle] = useState(document.title);
  const [categoryId, setCategoryId] = useState(document.categoryId);

  const categoryOptions = useMemo(() => [
    { value: "", label: LUMIERE_ROOT_CATEGORY_LABEL },
    ...categories.map((category) => ({
      value: category.id,
      label: categoryLabel(categories, category.id),
      pathLabel: getCategoryPath(categories, category.id).map((item) => item.label).join(" / "),
    })),
  ], [categories]);

  const documentLabel = document.documentType === "pdf" ? "PDF" : document.documentType === "image" ? "Hình ảnh" : "Markdown";

  return (
    <AdminCommandModal
      eyebrow="Finder · Tệp"
      title="Thông tin tệp"
      icon={document.documentType === "pdf" ? <FilePdf size={22} weight="duotone" /> : <FileText size={22} weight="duotone" />}
      busy={workspaceBusy}
      onClose={onClose}
      closeLabel="Đóng thông tin tệp"
      className="wiki-admin-document-command-modal"
    >
      <p className="wiki-admin-command-description">
        Tệp {documentLabel} được quản lý như một tệp trong Drive. Nội dung gốc chỉ đọc; bạn có thể đổi tên hoặc chuyển thư mục lưu.
      </p>
      <div className="wiki-document-metadata-note">
        <strong>{document.originalFileName}</strong>
        <span>{documentLabel} · nội dung chỉ đọc trong Explorer</span>
      </div>
      <form className="wiki-admin-command-form" onSubmit={(event) => {
        event.preventDefault();
        onSave({ title, categoryId: categoryId || null });
      }}>
        <label className="wiki-field">
          <span>Tên tệp</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} autoFocus disabled={workspaceBusy} />
        </label>
        <div className="wiki-field">
          <span>Lưu vào thư mục</span>
          <CategorySelect value={categoryId ?? ""} options={categoryOptions} onChange={setCategoryId} ariaLabel="Chọn thư mục cho tệp" placeholder={LUMIERE_ROOT_CATEGORY_LABEL} searchable disabled={workspaceBusy} />
        </div>
        <div className="wiki-admin-command-actions">
          <button className="wiki-secondary-button" type="button" onClick={onOpenAudit} disabled={workspaceBusy}>
            <ClipboardText size={18} weight="duotone" />
            Nhật ký thay đổi
          </button>
          <button className="wiki-secondary-button" type="button" onClick={onClose} disabled={workspaceBusy}>Huỷ</button>
          <button className="wiki-primary-button" type="submit" disabled={workspaceBusy}>
            <CheckCircle size={18} weight="duotone" />
            Lưu thông tin tệp
          </button>
        </div>
      </form>
    </AdminCommandModal>
  );
}
