import { useEffect } from "react";


import type { UploadState } from "./use-upload-state";

/** Releases the object URL of a previewed file and loads Markdown previews. */
export function usePreviewSources(upload: UploadState) {
  const { previewFile, previewOpen, setPreviewLoading, setMarkdownPreview, selectedPreviewUrl } = upload;

  useEffect(() => () => {
    if (selectedPreviewUrl) {
      URL.revokeObjectURL(selectedPreviewUrl);
    }
  }, [selectedPreviewUrl]);

  useEffect(() => {
    if (!previewOpen || !previewFile || !/\.(md|markdown)$/i.test(previewFile.file.name)) {
      setMarkdownPreview("");
      return undefined;
    }
    let cancelled = false;
    setPreviewLoading(true);
    void previewFile.file.text().then((text) => {
      if (!cancelled) {
        setMarkdownPreview(text);
      }
    }).catch(() => {
      if (!cancelled) {
        setMarkdownPreview("Không thể đọc nội dung Markdown để xem trước.");
      }
    }).finally(() => {
      if (!cancelled) {
        setPreviewLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [previewFile, previewOpen, setMarkdownPreview, setPreviewLoading]);
}
