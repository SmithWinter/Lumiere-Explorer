"use client";

import { CheckCircle, FolderPlus, SpinnerGap } from "@phosphor-icons/react";
import { useState, type FormEvent } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";

export type CategoryCreateDetails = {
  label: string;
  parentId: string | null;
};

type CategoryCreateModalProps = {
  initialParentId: string | null;
  parentLabel: string;
  workspaceBusy: boolean;
  onClose: () => void;
  onSave: (details: CategoryCreateDetails) => void | Promise<void>;
};

export function CategoryCreateModal({
  initialParentId,
  parentLabel,
  workspaceBusy,
  onClose,
  onSave,
}: CategoryCreateModalProps) {
  const [label, setLabel] = useState("");
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void onSave({ label, parentId: initialParentId });
  };

  return (
    <AdminCommandModal
      eyebrow="Finder · Thư mục"
      title="Tạo thư mục"
      icon={<FolderPlus size={22} weight="duotone" />}
      busy={workspaceBusy}
      onClose={onClose}
      closeLabel="Đóng tạo thư mục"
      className="wiki-admin-category-create-modal"
    >
      <p className="wiki-admin-command-description">Tạo thư mục mới ngay trong thư mục đang mở.</p>
      <form className="wiki-admin-command-form" onSubmit={handleSubmit} noValidate>
        <label className="wiki-field">
          <span>Tên thư mục</span>
          <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Ví dụ: Triển khai" maxLength={80} required disabled={workspaceBusy} autoFocus />
        </label>
        <div className="wiki-field">
          <span>Vị trí lưu</span>
          <div className="wiki-admin-fixed-location" aria-label={"Thư mục sẽ được tạo trong " + parentLabel}>
            <strong>{parentLabel}</strong>
            <small>Được lấy từ thư mục đang mở</small>
          </div>
        </div>
        <div className="wiki-admin-command-actions">
          <button className="wiki-secondary-button" type="button" onClick={onClose} disabled={workspaceBusy}>Huỷ</button>
          <button className="wiki-primary-button" type="submit" disabled={workspaceBusy}>
            {workspaceBusy ? <SpinnerGap className="wiki-spin" size={20} /> : <CheckCircle size={20} weight="duotone" />}
            Tạo thư mục
          </button>
        </div>
      </form>
    </AdminCommandModal>
  );
}
