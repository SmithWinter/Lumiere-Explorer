export const auditActionOptions = [
  { value: "", label: "Tất cả hành động" },
  { value: "upload", label: "Tải" },
  { value: "overwrite", label: "Ghi đè" },
  { value: "delete", label: "Xoá" },
  { value: "rename", label: "Đổi tên" },
  { value: "trash", label: "Đưa vào Thùng rác" },
  { value: "restore", label: "Khôi phục" },
  { value: "move", label: "Di chuyển" },
  { value: "copy", label: "Sao chép" },
  { value: "backup", label: "Sao lưu" },
  { value: "user", label: "Quản trị người dùng" },
] as const;

export const auditEntityKindOptions = [
  { value: "", label: "Tất cả" },
  { value: "category", label: "Thư mục" },
  { value: "flow", label: "Tệp" },
  { value: "document", label: "Tệp" },
  { value: "user", label: "Người dùng" },
  { value: "backup", label: "Bản sao lưu" },
] as const;

export const AUDIT_PAGE_SIZE = 30;
export const AUDIT_POLL_INTERVAL_MS = 15_000;
