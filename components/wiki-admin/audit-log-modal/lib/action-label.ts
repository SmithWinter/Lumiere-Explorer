export function actionLabel(action: string, metadata: Record<string, unknown>) {
  const labels: Record<string, string> = {
    "category.created": "Tạo thư mục",
    "category.updated": "Đổi tên thư mục",
    "category.deleted": "Xoá thư mục",
    "category.trashed": "Đưa thư mục vào Thùng rác",
    "flow.created": "Tải",
    "flow.replaced": "Ghi đè",
    "flow.updated": "Đổi tên",
    "flow.deleted": "Xoá",
    "flow.trashed": "Đưa vào Thùng rác",
    "flow.purged": "Xoá vĩnh viễn",
    "flow.version_restored": "Khôi phục",
    "document.created": "Tải",
    "document.updated": "Đổi tên",
    "document.deleted": "Xoá",
    "document.trashed": "Đưa vào Thùng rác",
    "document.purged": "Xoá vĩnh viễn",
    "document.version_restored": "Khôi phục",
    "items.moved": "Di chuyển",
    "items.copied": "Sao chép",
    "backup.restored": "Khôi phục bản sao lưu",
    "backup.exported": "Sao lưu",
    "backup.prepared": "Sao lưu",
    "trash.restored": "Khôi phục từ Thùng rác",
    "trash.emptied": "Xoá vĩnh viễn trong Thùng rác",
    "user.created": "Tạo người dùng",
    "user.role_changed": "Đổi vai trò",
    "user.access_granted": "Cấp quyền",
    "user.access_revoked": "Thu hồi quyền",
    "user.profile_updated": "Cập nhật hồ sơ",
  };
  if (action === "document.updated" && metadata.contentChanged === true) return "Cập nhật nội dung";
  if (action === "flow.updated" && metadata.categoryChanged === true) return "Di chuyển";
  if (action === "flow.extracted") return "Giải nén";
  return labels[action] ?? action.replaceAll(".", " · ");
}
