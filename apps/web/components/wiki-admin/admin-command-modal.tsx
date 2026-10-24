"use client";

import { X } from "@phosphor-icons/react";
import { useCallback, useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";

type AdminCommandModalProps = {
  eyebrow: string;
  title: string;
  icon?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  className?: string;
  closeLabel?: string;
  page?: boolean;
};

const ADMIN_COMMAND_MODAL_CLOSE_DURATION_MS = 300;

export function AdminCommandModal({
  eyebrow,
  title,
  icon,
  children,
  onClose,
  busy = false,
  className = "",
  closeLabel = "Đóng cửa sổ",
  page = false,
}: AdminCommandModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const isClosingRef = useRef(false);
  const titleId = useId();
  const [isClosing, setIsClosing] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const clearSelection = useWikiWorkspaceStore((state) => state.clearSelection);

  const requestClose = useCallback(() => {
    if (busy || isClosingRef.current) {
      return;
    }

    isClosingRef.current = true;
    setIsClosing(true);
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      onClose();
    }, prefersReducedMotion ? 0 : ADMIN_COMMAND_MODAL_CLOSE_DURATION_MS);
  }, [busy, onClose]);

  useEffect(() => {
    if (!page) {
      setPortalTarget(document.body);
    }
  }, [page]);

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
        event.preventDefault();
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

  if (page) {
    return (
      <section className={`wiki-admin-command-page ${className}`} aria-label={title}>
        {children}
      </section>
    );
  }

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
        className={`wiki-admin-flow-modal wiki-admin-command-modal ${className}${isClosing ? " is-closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="wiki-admin-flow-modal-header">
          <div className="wiki-admin-command-modal-heading">
            {icon ? <div className="wiki-admin-panel-icon" aria-hidden="true">{icon}</div> : null}
            <div>
              <p className="wiki-eyebrow">{eyebrow}</p>
              <h2 id={titleId}>{title}</h2>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            className="wiki-admin-flow-modal-close"
            type="button"
            aria-label={closeLabel}
            disabled={busy}
            onClick={requestClose}
          >
            <X size={24} weight="bold" aria-hidden="true" />
          </button>
        </header>
        <div className="wiki-admin-command-modal-body">{children}</div>
      </section>
    </div>,
    portalTarget,
  );
}
