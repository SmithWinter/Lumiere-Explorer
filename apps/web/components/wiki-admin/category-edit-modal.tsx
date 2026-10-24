"use client";

import { CheckCircle, SpinnerGap, X } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";

import type { WikiCategory } from "@/lib/wiki-types";
import { usePortalTarget } from "@/lib/wiki-portal-target";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";

export type CategoryEditUpdate = {
  label: string;
};

type CategoryEditModalProps = {
  category: WikiCategory;
  workspaceBusy: boolean;
  onClose: () => void;
  onSave: (details: CategoryEditUpdate) => void | Promise<void>;
};

const CATEGORY_MODAL_CLOSE_DURATION_MS = 360;

export function CategoryEditModal({ category, workspaceBusy, onClose, onSave }: CategoryEditModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const isClosingRef = useRef(false);
  const [isClosing, setIsClosing] = useState(false);
  const portalTarget = usePortalTarget();
  const [label, setLabel] = useState(category.label);
  const clearSelection = useWikiWorkspaceStore((state) => state.clearSelection);

  // Another folder, or a rename saved elsewhere, restarts the form; adjusted while rendering, not in an effect.
  const categoryKey = `${category.id}\u0000${category.label}`;
  const [formCategoryKey, setFormCategoryKey] = useState(categoryKey);
  if (formCategoryKey !== categoryKey) {
    setFormCategoryKey(categoryKey);
    setLabel(category.label);
  }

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
    }, prefersReducedMotion ? 0 : CATEGORY_MODAL_CLOSE_DURATION_MS);
  }, [onClose]);

  useEffect(() => {
    clearSelection();
  }, [clearSelection]);

  useEffect(() => {
    if (!portalTarget) {
      return undefined;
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

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void onSave({ label });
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
        className={`wiki-admin-flow-modal wiki-admin-category-modal${isClosing ? " is-closing" : ""}`}
        id="admin-category-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-category-edit-modal-title"
      >
        <header className="wiki-admin-flow-modal-header">
          <div>
            <p className="wiki-eyebrow">Quản lý thư mục</p>
            <h2 id="admin-category-edit-modal-title">Chỉnh sửa thư mục</h2>
          </div>
          <button
            ref={closeButtonRef}
            className="wiki-admin-flow-modal-close"
            type="button"
            aria-label="Đóng chỉnh sửa thư mục"
            onClick={requestClose}
          >
            <X size={24} weight="bold" aria-hidden="true" />
          </button>
        </header>

        <div className="wiki-admin-category-modal-content">
          <p className="wiki-admin-category-modal-path">{category.label}</p>
          <form className="wiki-admin-category-edit-form" onSubmit={handleSubmit}>
            <label className="wiki-field">
              <span>Tên thư mục</span>
              <input
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                maxLength={80}
                disabled={workspaceBusy}
                required
              />
            </label>
            <div className="wiki-admin-category-modal-actions">
              <button className="wiki-secondary-button" type="button" onClick={requestClose} disabled={workspaceBusy}>
                Huỷ
              </button>
              <button className="wiki-primary-button" type="submit" disabled={workspaceBusy}>
                {workspaceBusy ? <SpinnerGap className="wiki-spin" size={20} /> : <CheckCircle size={20} weight="duotone" />}
                Lưu thư mục
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>,
    portalTarget,
  );
}
