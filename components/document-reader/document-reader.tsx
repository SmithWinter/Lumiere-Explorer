"use client";

import { useMemo } from "react";

import { EmbeddedFileReaderShell } from "@/components/embedded-file-reader-shell";
import { apiUrl } from "@/lib/wiki-api";
import { getCategoryPath, formatBytes } from "@/lib/wiki-formatters";
import { useWikiWorkspaceQuery } from "@/lib/wiki-queries";
import { useDocumentContent } from "./hooks/use-document-content";
import { documentTypeInfo } from "./lib/document-type-info";
import { DocumentContentSurface } from "./parts/document-content-surface";
import { DocumentPage } from "./parts/document-page";
import { DocumentErrorScreen, DocumentLoadingScreen } from "./parts/document-status-screens";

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
