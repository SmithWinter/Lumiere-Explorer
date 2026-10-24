import { WarningCircle } from "@phosphor-icons/react";

import { WikiBrandLoader } from "@/components/wiki-brand-loader";
import type { WikiDocument } from "@/lib/wiki-types";
import { MarkdownDocumentPreview } from "./markdown-document-preview";

type DocumentContentSurfaceProps = {
  document: WikiDocument;
  contentUrl: string;
  markdown: string | null;
  contentLoading: boolean;
  contentError: string | null;
  imageError: boolean;
  onImageError: () => void;
};

/** The PDF frame, the image, or the rendered Markdown, depending on the document type. */
export function DocumentContentSurface({
  document,
  contentUrl,
  markdown,
  contentLoading,
  contentError,
  imageError,
  onImageError,
}: DocumentContentSurfaceProps) {
  return (
    document.documentType === "pdf" ? (
      <section className="document-reader-pdf-shell" aria-label="Trình đọc PDF">
        <iframe className="document-reader-pdf" title={`${document.title} PDF`} src={contentUrl} />
      </section>
    ) : document.documentType === "image" ? (
      <section className="document-reader-image-shell" aria-label={`Trình đọc hình ảnh ${document.title}`}>
        {imageError ? (
          <section className="document-reader-error" role="alert">
            <WarningCircle size={28} weight="duotone" aria-hidden="true" />
            <p>Không thể hiển thị hình ảnh này. Bạn có thể tải tệp gốc để mở bằng ứng dụng khác.</p>
          </section>
        ) : (
          <div className="document-reader-image-canvas">
            <img
              className="document-reader-image"
              src={contentUrl}
              alt={document.title}
              onError={onImageError}
            />
          </div>
        )}
      </section>
    ) : contentLoading ? (
      <div className="document-reader-loading"><WikiBrandLoader label="Đang đọc Markdown..." /></div>
    ) : contentError ? (
      <section className="document-reader-error" role="alert"><WarningCircle size={28} weight="duotone" aria-hidden="true" /><p>{contentError}</p></section>
    ) : (
      <MarkdownDocumentPreview content={markdown ?? ""} />
    )
  );
}
