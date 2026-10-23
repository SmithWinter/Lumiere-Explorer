import Link from "next/link";
import { ArrowLeft, ArrowUpRight, DownloadSimple } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { LUMIERE_ROOT_CATEGORY_LABEL, formatBytes } from "@/lib/wiki-formatters";
import type { WikiCategory, WikiDocument } from "@/lib/wiki-types";

type DocumentPageProps = {
  document: WikiDocument;
  categoryPath: WikiCategory[];
  documentIcon: ReactNode;
  documentLabel: string;
  contentUrl: string;
  downloadUrl: string;
  children: ReactNode;
};

/** The standalone /documents/[id] page: title bar, actions and the content. */
export function DocumentPage({ document, categoryPath, documentIcon, documentLabel, contentUrl, downloadUrl, children }: DocumentPageProps) {
  return (
    <main className="document-reader-page">
      <header className="document-reader-header">
        <div className="document-reader-header-copy">
          <Link className="document-reader-back" href="/explorer">
            <ArrowLeft size={18} weight="bold" aria-hidden="true" />
            <span>Về Explorer</span>
          </Link>
          <div className="document-reader-breadcrumb" aria-label="Vị trí tệp">
            <span>{LUMIERE_ROOT_CATEGORY_LABEL}</span>
            {categoryPath.map((category) => <span key={category.id}>/ {category.label}</span>)}
          </div>
          <div className="document-reader-title-line">
            {documentIcon}
            <div>
              <p className="wiki-eyebrow">{documentLabel}</p>
              <h1 title={document.title}>{document.title}</h1>
            </div>
          </div>
          <p className="document-reader-original-file" title={document.originalFileName}>
            <span>Tệp gốc</span>
            <code>{document.originalFileName}</code>
          </p>
        </div>
        <div className="document-reader-actions">
          <span className="document-reader-size">{formatBytes(document.sizeBytes)}</span>
          {document.documentType === "pdf" ? (
            <a className="wiki-secondary-button" href={contentUrl} target="_blank" rel="noreferrer">
              <ArrowUpRight size={18} weight="bold" aria-hidden="true" />
              Mở tab mới
            </a>
          ) : null}
          <a className="wiki-secondary-button" href={downloadUrl} download={document.originalFileName} aria-label={`Tải tệp gốc ${document.originalFileName}`}>
            <DownloadSimple size={18} weight="duotone" aria-hidden="true" />
            Tải tệp
          </a>
        </div>
      </header>
      {children}
    </main>
  );
}
