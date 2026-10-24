import type { WikiAuditEntityKind, WikiAuditItem } from "@/lib/wiki-types";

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

export function auditQueryParams(page: number, filterKind: WikiAuditEntityKind | "", entityId: string | undefined, action: string) {
  const params = new URLSearchParams({ page: String(page), limit: String(AUDIT_PAGE_SIZE) });
  if (filterKind) params.set("entityKind", filterKind);
  if (entityId) params.set("entityId", entityId);
  if (action) params.set("action", action);
  return params;
}

export function sortAuditItems(items: WikiAuditItem[]) {
  return [...items].sort((left, right) => {
    const leftTime = Date.parse(left.createdAt);
    const rightTime = Date.parse(right.createdAt);
    if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) {
      return leftTime - rightTime;
    }
    if (Number.isFinite(leftTime) !== Number.isFinite(rightTime)) {
      return Number.isFinite(leftTime) ? -1 : 1;
    }
    return left.id.localeCompare(right.id);
  });
}

export function mergeAuditItems(current: WikiAuditItem[], incoming: WikiAuditItem[]) {
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  return sortAuditItems([...byId.values()]);
}

export function scrollTerminalToLatest(node: HTMLDivElement, behavior: ScrollBehavior = "auto") {
  node.scrollTo({ top: node.scrollHeight, behavior });
}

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

export function metadataLabel(metadata: Record<string, unknown>) {
  const labels: Record<string, string> = {
    title: "tên",
    fileName: "tên tệp",
    originalFileName: "tên tệp gốc",
    sizeBytes: "dung lượng",
    documentType: "định dạng",
    categories: "thư mục",
    flows: "Archify",
    documents: "tài liệu",
    encrypted: "mã hoá",
    contentChanged: "nội dung thay đổi",
    categoryChanged: "thư mục thay đổi",
    displayNameChanged: "tên hiển thị thay đổi",
    avatarChanged: "ảnh đại diện thay đổi",
    role: "vai trò",
    count: "số lượng",
  };
  return Object.entries(metadata)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => `${labels[key] ?? "chi tiết"}: ${typeof value === "boolean" ? value ? "Có" : "Không" : String(value)}`)
    .join(" · ");
}
