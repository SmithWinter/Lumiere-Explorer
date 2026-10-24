"use client";

import { useMemo } from "react";
import { FileImage, FilePdf, FileText, WarningCircle } from "@phosphor-icons/react";
import Link from "next/link";

import { EmbeddedFileReaderShell } from "@/components/embedded-file-reader-shell";
import { apiUrl } from "@/lib/wiki-api";
import { getCategoryPath, formatBytes } from "@/lib/wiki-formatters";
import { useWikiWorkspaceQuery } from "@/lib/wiki-queries";
import { useDocumentContent } from "./hooks/use-document-content";
import { DocumentContentSurface } from "./parts/document-content-surface";
import { DocumentPage } from "./parts/document-page";
import type { WikiDocument } from "@/lib/wiki-types";
import { WikiBrandLoader } from "@/components/wiki-brand-loader";

type DocumentReaderProps = {
  documentId: string;
  embedded?: boolean;
};

export function DocumentReader({ documentId, embedded = false }: DocumentReaderProps) {
  const workspaceQuery = useWikiWorkspaceQuery(true);
  const document = workspaceQuery.data?.documents.find((item) => item.id === documentId) ?? null;
  const { markdown, contentLoading, contentError, imageError, setImageError } = useDocumentContent(document);

  const categoryPath = useMemo(
    () => document ? getCategoryPath(workspaceQuery.data?.categories ?? [], document.categoryId) : [],
    [document, workspaceQuery.data?.categories],
  );

  if (workspaceQuery.isPending) {
    return <DocumentLoadingScreen embedded={embedded} />;
  }

  if (workspaceQuery.isError || !document) {
    return <DocumentErrorScreen embedded={embedded} />;
  }

  const contentUrl = apiUrl(`/wiki/documents/${encodeURIComponent(document.id)}/content`);
  const downloadUrl = apiUrl(`/wiki/documents/${encodeURIComponent(document.id)}/download`);
  const { documentLabel, documentIcon } = documentTypeInfo(document);
  const contentSurface = (
    <DocumentContentSurface
      document={document}
      contentUrl={contentUrl}
      markdown={markdown}
      contentLoading={contentLoading}
      contentError={contentError}
      imageError={imageError}
      onImageError={() => setImageError(true)}
    />
  );

  if (embedded) {
    return (
      <EmbeddedFileReaderShell
        title={document.title}
        typeLabel={documentLabel}
        sizeLabel={formatBytes(document.sizeBytes)}
        icon={documentIcon}
        downloadUrl={downloadUrl}
        downloadName={document.originalFileName}
        downloadAriaLabel={`Tải tệp gốc ${document.originalFileName}`}
        openUrl={document.documentType === "pdf" ? contentUrl : undefined}
        openAriaLabel={`Mở ${document.title} trong tab mới`}
      >
        {contentSurface}
      </EmbeddedFileReaderShell>
    );
  }

  return (
    <DocumentPage
      document={document}
      categoryPath={categoryPath}
      documentIcon={documentIcon}
      documentLabel={documentLabel}
      contentUrl={contentUrl}
      downloadUrl={downloadUrl}
    >
      {contentSurface}
    </DocumentPage>
  );
}

/** The label and icon the reader shows for each kind of document. */
function documentTypeInfo(document: WikiDocument) {
  const documentLabel = document.documentType === "pdf"
    ? "PDF"
    : document.documentType === "image"
      ? "Hình ảnh"
      : "Markdown";
  const documentIcon = document.documentType === "pdf"
    ? <FilePdf size={28} weight="duotone" aria-hidden="true" />
    : document.documentType === "image"
      ? <FileImage size={28} weight="duotone" aria-hidden="true" />
      : <FileText size={28} weight="duotone" aria-hidden="true" />;

  return { documentLabel, documentIcon };
}

function DocumentLoadingScreen({ embedded }: { embedded: boolean }) {
  return (
    <main className={embedded ? "document-reader-embedded document-reader-loading" : "archify-page archify-page-loading"}><WikiBrandLoader label="Đang mở tệp..." /></main>
  );
}

function DocumentErrorScreen({ embedded }: { embedded: boolean }) {
  return (
    <main className={embedded ? "document-reader-embedded document-reader-error-page" : "archify-page archify-page-loading"}>
      <section className="archify-reader-error" aria-labelledby="document-reader-error-title">
        <WarningCircle size={34} weight="duotone" aria-hidden="true" />
        <p className="archify-reader-error-eyebrow">Không thể mở tệp</p>
        <h1 id="document-reader-error-title">Tệp không khả dụng</h1>
        <p>{embedded ? "Đóng cửa sổ để quay lại Explorer và thử lại." : "Vui lòng quay lại Explorer và thử lại."}</p>
        {!embedded ? <Link className="wiki-primary-button" href="/explorer">Về Explorer</Link> : null}
      </section>
    </main>
  );
}
