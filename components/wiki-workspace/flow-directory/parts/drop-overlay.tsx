import { UploadSimple } from "@phosphor-icons/react";

import { LUMIERE_ROOT_CATEGORY_LABEL } from "@/lib/wiki-formatters";
import type { WikiCategory } from "@/lib/wiki-types";

type DropOverlayProps = {
  isFolderScanning: boolean;
  currentCategory: WikiCategory | null;
};

export function DropOverlay({ isFolderScanning, currentCategory }: DropOverlayProps) {
  return (
      <div className={`wiki-directory-drop-overlay${isFolderScanning ? " is-scanning" : ""}`} role="status" aria-live="polite">
        <UploadSimple size={32} weight="duotone" aria-hidden="true" />
        <strong>{isFolderScanning ? "Đang đọc thư mục..." : "Thả tệp hoặc thư mục để thêm vào Explorer"}</strong>
        <span>Tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP · Lưu vào {currentCategory?.label ?? LUMIERE_ROOT_CATEGORY_LABEL}</span>
        {isFolderScanning ? <div className="wiki-upload-indeterminate-bar" aria-hidden="true"><span /></div> : null}
      </div>
  );
}
