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
