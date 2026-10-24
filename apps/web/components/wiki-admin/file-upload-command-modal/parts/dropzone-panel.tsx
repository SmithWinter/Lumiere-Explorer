import { FileText, FolderOpen, UploadSimple } from "@phosphor-icons/react";
import type { UploadState } from "../hooks/use-upload-state";
import type { UploadHandlers } from "../types";

type DropzonePanelProps = {
  upload: UploadState;
  handlers: UploadHandlers;
};

export function DropzonePanel({ upload, handlers }: DropzonePanelProps) {
  const { file, manifest, isDropActive, batchError, setIsDropActive, fileInputRef, folderInputRef, selectedFileError, busy } = upload;
  const { chooseFiles, handleDrop } = handlers;

  return (
    <section className="wiki-upload-add-panel" aria-labelledby="wiki-upload-add-title">
      <div className="wiki-upload-section-heading">
        <span className="wiki-upload-kicker">Thêm nguồn</span>
        <h3 id="wiki-upload-add-title">Đưa tệp vào đây</h3>
        <p>Kéo thả trực tiếp hoặc chọn từ máy. Thư mục sẽ được đọc theo cấu trúc bên trong.</p>
      </div>
      <div
        className={`wiki-upload-dropzone${isDropActive ? " is-dragging" : ""}`}
        onDragOver={(event) => { event.preventDefault(); setIsDropActive(true); }}
        onDragLeave={() => setIsDropActive(false)}
        onDrop={handleDrop}
        role="group"
        aria-label="Thêm tệp và thư mục vào hàng đợi"
      >
        <div className="wiki-upload-dropzone-icon"><UploadSimple size={25} weight="duotone" aria-hidden="true" /></div>
        <strong>{isDropActive ? "Thả để thêm vào hàng đợi" : "Kéo thả để thêm tệp hoặc thư mục"}</strong>
        <span>Archify, PDF, Markdown, PNG/JPEG/GIF/WebP · tối đa 512 MB mỗi tệp</span>
        <div className="wiki-upload-source-actions">
          <button className="wiki-secondary-button" type="button" onClick={() => fileInputRef.current?.click()} disabled={busy}>
            <FileText size={17} weight="duotone" aria-hidden="true" /> Chọn tệp
          </button>
          <button className="wiki-tertiary-button wiki-upload-folder-button" type="button" onClick={() => folderInputRef.current?.click()} disabled={busy}>
            <FolderOpen size={17} weight="duotone" aria-hidden="true" /> Chọn thư mục
          </button>
        </div>
        <input ref={fileInputRef} type="file" multiple accept=".archify,.pdf,.md,.markdown,.png,.jpg,.jpeg,.gif,.webp,application/pdf,text/markdown,image/png,image/jpeg,image/gif,image/webp" onChange={(event) => chooseFiles(Array.from(event.target.files ?? []))} disabled={busy} />
        <input {...({ webkitdirectory: "", directory: "" } as Record<string, string>)} ref={folderInputRef} type="file" multiple onChange={(event) => chooseFiles(Array.from(event.target.files ?? []))} disabled={busy} />
      </div>
      {manifest?.errors.length ? <div className="wiki-upload-notice" role="status">{manifest.errors.join(" ")}</div> : null}
      {batchError ? <div className="wiki-upload-notice is-error" role="alert">{batchError}</div> : null}
      {file && selectedFileError ? <span className="wiki-form-error" role="alert">{selectedFileError}</span> : null}
      <div className="wiki-upload-guidance">
        <FolderOpen size={17} weight="duotone" aria-hidden="true" />
        <span>Có thể thêm nhiều lần; tệp mới sẽ nối vào hàng đợi và lưu trong thư mục đích.</span>
      </div>
    </section>
  );
}
