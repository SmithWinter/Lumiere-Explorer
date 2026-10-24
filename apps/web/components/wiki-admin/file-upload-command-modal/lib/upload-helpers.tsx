import type { WikiUploadConflict } from "@/lib/wiki-types";
import type { FolderUploadProgressItem, FolderUploadProgress } from "@/lib/wiki-folder-upload";

export function uploadConflictDetails(conflicts: WikiUploadConflict[]) {
  return (
    <ul className="wiki-upload-conflict-list">
      {conflicts.map((conflict) => (
        <li key={`${conflict.kind}-${conflict.id}`}>
          <strong>{conflict.fileName}</strong>
          <span>{conflict.incomingPath ? `Tải lên từ ${conflict.incomingPath} · ` : ""}{conflict.folderLabel}</span>
        </li>
      ))}
    </ul>
  );
}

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

export function jobStatusLabel(status: FolderUploadProgress["status"] | null) {
  switch (status) {
    case "completed": return "Đã hoàn tất";
    case "completed_with_errors": return "Hoàn tất với một số tệp chưa tải lên";
    case "failed": return "Tải lên thất bại";
    case "expired": return "Tải lên đã hết thời gian chờ";
    default: return "Sẵn sàng upload";
  }
}

export function titleFromFile(file: File | null) {
  if (!file) {
    return "";
  }
  return file.name.replace(/\.[^.]+$/, "").trim() || file.name;
}
