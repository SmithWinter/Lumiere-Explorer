import { ArrowUpRight, DownloadSimple } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type EmbeddedFileReaderShellProps = {
  className?: string;
  title: string;
  typeLabel: string;
  sizeLabel: string;
  icon: ReactNode;
  downloadUrl: string;
  downloadName: string;
  downloadAriaLabel: string;
  openUrl?: string;
  openAriaLabel?: string;
  children: ReactNode;
};

export function EmbeddedFileReaderShell({
  className,
  title,
  typeLabel,
  sizeLabel,
  icon,
  downloadUrl,
  downloadName,
  downloadAriaLabel,
  openUrl,
  openAriaLabel,
  children,
}: EmbeddedFileReaderShellProps) {
  return (
    <main className={`document-reader-embedded document-reader-embedded-shell${className ? ` ${className}` : ""}`}>
      <header className="document-reader-embedded-toolbar" aria-label="Thông tin tệp">
        <div className="document-reader-embedded-file-card">
          <div className="document-reader-embedded-file-icon" aria-hidden="true">{icon}</div>
          <div className="document-reader-embedded-file-copy">
            <strong title={title}>{title}</strong>
            <small>{typeLabel} · {sizeLabel}</small>
          </div>
        </div>
        <div className="document-reader-embedded-actions">
          <a className="document-reader-surface-link" href={downloadUrl} download={downloadName} aria-label={downloadAriaLabel}>
            <DownloadSimple size={17} weight="duotone" aria-hidden="true" />
            Tải tệp
          </a>
          {openUrl ? (
            <a className="document-reader-surface-link" href={openUrl} target="_blank" rel="noreferrer" aria-label={openAriaLabel}>
              <ArrowUpRight size={17} weight="bold" aria-hidden="true" />
              Mở tab mới
            </a>
          ) : null}
        </div>
      </header>
      <div className="document-reader-embedded-content">{children}</div>
    </main>
  );
}
