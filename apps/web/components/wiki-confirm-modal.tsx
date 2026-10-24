"use client";

import { CheckCircle, SpinnerGap, WarningCircle } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";

import { AdminCommandModal } from "@/components/wiki-admin/admin-command-modal";

export type WikiConfirmRequest = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warning";
  details?: ReactNode;
  onConfirm: () => void | Promise<void>;
};

type WikiConfirmModalProps = {
  request: WikiConfirmRequest | null;
  onCancel: () => void;
};

export function WikiConfirmModal({ request, onCancel }: WikiConfirmModalProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const tone = request?.tone ?? "danger";

  // A new request starts unconfirmed; adjusted while rendering so the old spinner never shows on it.
  const [confirmingRequest, setConfirmingRequest] = useState(request);
  if (confirmingRequest !== request) {
    setConfirmingRequest(request);
    setIsConfirming(false);
  }

  const handleConfirm = async () => {
    if (!request || isConfirming) {
      return;
    }

    setIsConfirming(true);
    try {
      await request.onConfirm();
      onCancel();
    } finally {
      setIsConfirming(false);
    }
  };

  if (!request) {
    return null;
  }

  return (
    <AdminCommandModal
      eyebrow="Xác nhận thao tác"
      title={request.title}
      icon={<WarningCircle className="wiki-confirm-modal-icon" size={26} weight="duotone" />}
      busy={isConfirming}
      onClose={onCancel}
      closeLabel="Huỷ xác nhận"
      className={`wiki-confirm-modal wiki-confirm-modal-${tone}`}
    >
      <p className="wiki-confirm-modal-message">{request.message}</p>
      {request.details ? <div className="wiki-confirm-modal-details">{request.details}</div> : null}
      <div className="wiki-admin-command-actions wiki-confirm-modal-actions">
        <button className="wiki-secondary-button" type="button" onClick={onCancel} disabled={isConfirming}>
          {request.cancelLabel ?? "Huỷ"}
        </button>
        <button
          className={`wiki-primary-button wiki-confirm-modal-${tone}-button`}
          type="button"
          onClick={() => void handleConfirm()}
          disabled={isConfirming}
        >
          {isConfirming ? <SpinnerGap className="wiki-spin" size={18} aria-hidden="true" /> : <CheckCircle size={18} weight="duotone" aria-hidden="true" />}
          {isConfirming ? "Đang xử lý..." : request.confirmLabel ?? "Xác nhận"}
        </button>
      </div>
    </AdminCommandModal>
  );
}
