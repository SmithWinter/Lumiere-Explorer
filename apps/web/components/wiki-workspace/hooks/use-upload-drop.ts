import { useCallback, type Dispatch, type SetStateAction } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { showWikiToast } from "@/lib/wiki-notifications";
import { invalidateWikiSearchCache } from "@/lib/wiki-queries";
import { createWikiFilesDropManifest, type WikiFolderDropManifest } from "@/lib/wiki-folder-drop";
import type { FolderUploadProgress } from "@/lib/wiki-folder-upload";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";

type UseUploadDropOptions = {
  isAdmin: boolean;
  setAdminCommand: Dispatch<SetStateAction<WikiAdminCommandRequest | null>>;
  refreshWorkspace: () => Promise<void>;
};

/** Turns dropped files or folders into an upload command and reports folder upload results. */
export function useUploadDrop({ isAdmin, setAdminCommand, refreshWorkspace }: UseUploadDropOptions) {
  const queryClient = useQueryClient();

  const handleDocumentFileDrop = (files: File[], categoryId: string | null) => {
    if (!isAdmin) {
      return;
    }

    const hasRelativePath = files.some((file) => Boolean((file as File & { webkitRelativePath?: string }).webkitRelativePath));
    if (files.length === 1 && !hasRelativePath) {
      setAdminCommand({ type: "upload-file", categoryId, file: files[0] });
      return;
    }

    handleFolderDrop(createWikiFilesDropManifest(files), categoryId);
  };

  const handleFolderDrop = (manifest: WikiFolderDropManifest, categoryId: string | null) => {
    if (!isAdmin) {
      return;
    }
    if (manifest.errors.some((error) => /vượt quá|giới hạn/.test(error))) {
      showWikiToast(manifest.errors.join(" "), "warning");
      return;
    }
    const eligibleCount = manifest.entries.filter((entry) => entry.status === "eligible").length;
    if (eligibleCount === 0) {
      showWikiToast(
        manifest.errors[0] ?? "Thư mục không có tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP hợp lệ để tải lên.",
        "warning",
      );
      return;
    }
    setAdminCommand({ type: "upload-file", categoryId, manifest });
  };

  const handleFolderUploadCompleted = useCallback((progress: FolderUploadProgress) => {
    void refreshWorkspace();
    void invalidateWikiSearchCache(queryClient);
    if (progress.status === "completed") {
      showWikiToast("Đã lưu toàn bộ tệp hợp lệ trong thư mục.", "success");
    } else if (progress.status === "completed_with_errors") {
      showWikiToast("Đã tải thư mục lên. Hãy xem lại các tệp bị bỏ qua hoặc thất bại.", "warning");
    } else {
      showWikiToast("Việc tải thư mục lên kết thúc trước khi lưu được tệp hợp lệ.", "warning");
    }
  }, [queryClient, refreshWorkspace]);

  return { handleDocumentFileDrop, handleFolderDrop, handleFolderUploadCompleted };
}
