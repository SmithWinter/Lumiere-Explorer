import type { FolderUploadProgressItem } from "@/lib/wiki-folder-upload";

export function itemStatusLabel(item: FolderUploadProgressItem) {
  switch (item.status) {
    case "queued": return "Đang chờ";
    case "uploading": return "Đang upload";
    case "validating": return "Đang kiểm tra";
    case "stored": return "Đã lưu";
    case "skipped": return "Đã bỏ qua";
    default: return "Thất bại";
  }
}
