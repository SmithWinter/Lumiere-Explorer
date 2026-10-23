import { ArrowLeft } from "@phosphor-icons/react";
import { FlowPlayer } from "@/components/wiki-admin/flow-player";
import { classifyWikiUpload } from "@/lib/wiki-validation";
import type { UploadState } from "../hooks/use-upload-state";

type UploadPreviewProps = {
  upload: UploadState;
};

export function UploadPreview({ upload }: UploadPreviewProps) {
  const { inspection, previewFile, previewOpen, previewLoading, markdownPreview, setPreviewOpen, selectedPreviewUrl, busy } = upload;

  if (!previewOpen || !previewFile) {
    return null;
  }
  const kind = classifyWikiUpload(previewFile.file);
  return (
    <div className="wiki-unified-upload-preview" aria-label={`Xem trước ${previewFile.label}`}>
      <div className="wiki-unified-upload-preview-toolbar">
        <button className="wiki-secondary-button" type="button" onClick={() => setPreviewOpen(false)} disabled={busy}>
          <ArrowLeft size={18} weight="duotone" /> Quay lại danh sách
        </button>
        <strong>{previewFile.label}</strong>
      </div>
      {kind === "archify" && inspection?.status === "valid" ? (
        <FlowPlayer
          ariaLabel="Xem trước gói Archify"
          title={`${previewFile.label} - bản xem trước`}
          toolbarLabel="Xem trước Archify"
          entrypointLabel="Chưa lưu"
          srcDoc={inspection.result.previewHtml}
          frameClassName="wiki-unified-upload-preview-frame"
        />
      ) : kind === "document" && /\.pdf$/i.test(previewFile.file.name) && selectedPreviewUrl ? (
        <iframe className="wiki-unified-upload-pdf-preview" title={`Xem trước ${previewFile.label}`} src={selectedPreviewUrl} />
      ) : kind === "document" && /\.(png|jpe?g|gif|webp)$/i.test(previewFile.file.name) && selectedPreviewUrl ? (
        <img className="wiki-unified-upload-image-preview" src={selectedPreviewUrl} alt={`Xem trước ${previewFile.label}`} />
      ) : kind === "document" ? (
        <pre className="wiki-unified-upload-markdown-preview">{previewLoading ? "Đang đọc Markdown…" : markdownPreview}</pre>
      ) : (
        <div className="wiki-unified-upload-preview-error" role="alert">{inspection?.status === "invalid" ? inspection.message : "Tệp không hỗ trợ xem trước."}</div>
      )}
      {kind === "archify" && inspection?.status === "invalid" ? <div className="wiki-unified-upload-preview-error" role="alert">{inspection.message}</div> : null}
    </div>
  );
}
