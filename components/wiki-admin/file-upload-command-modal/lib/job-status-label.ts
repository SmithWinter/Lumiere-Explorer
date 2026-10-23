import type { FolderUploadProgress } from "@/lib/wiki-folder-upload";

export function jobStatusLabel(status: FolderUploadProgress["status"] | null) {
  switch (status) {
    case "completed": return "Đã hoàn tất";
    case "completed_with_errors": return "Hoàn tất với một số tệp chưa tải lên";
    case "failed": return "Tải lên thất bại";
    case "expired": return "Tải lên đã hết thời gian chờ";
    default: return "Sẵn sàng upload";
  }
}
