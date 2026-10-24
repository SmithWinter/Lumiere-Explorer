const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_EMAIL_LENGTH = 254;
export const MAX_CATEGORY_LABEL_LENGTH = 80;
export const MAX_FLOW_TITLE_LENGTH = 120;
export const MAX_WIKI_UPLOAD_BYTES = 512 * 1024 * 1024;
export const MAX_FLOW_UPLOAD_BYTES = MAX_WIKI_UPLOAD_BYTES;
export const MAX_DOCUMENT_UPLOAD_BYTES = MAX_WIKI_UPLOAD_BYTES;
export const MAX_MARKDOWN_DOCUMENT_BYTES = 2 * 1024 * 1024;
export const MAX_BACKUP_UPLOAD_BYTES = 512 * 1024 * 1024;
export const BACKUP_PASSWORD_MIN_LENGTH = 8;
export const BACKUP_PASSWORD_MAX_LENGTH = 128;
export const MAX_BACKUP_FILE_NAME_LENGTH = 80;

export type WikiUploadKind = "archify" | "document" | "unsupported";

export const WIKI_SUPPORTED_UPLOAD_MESSAGE = "Chỉ hỗ trợ file .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.";

export function classifyWikiUpload(file: File | null): WikiUploadKind {
  if (!file) {
    return "unsupported";
  }

  const fileName = file.name.toLowerCase();
  if (fileName.endsWith(".archify")) {
    return "archify";
  }
  if (fileName.endsWith(".pdf") || fileName.endsWith(".md") || fileName.endsWith(".markdown")
    || fileName.endsWith(".png") || fileName.endsWith(".jpg") || fileName.endsWith(".jpeg")
    || fileName.endsWith(".gif") || fileName.endsWith(".webp")) {
    return "document";
  }

  return "unsupported";
}

export function normalizeEmailInput(value: string) {
  return value.trim().toLowerCase();
}

export function emailValidationMessage(value: string) {
  const normalized = normalizeEmailInput(value);

  if (!normalized) {
    return "Vui lòng nhập email công việc.";
  }

  if (normalized.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(normalized)) {
    return "Vui lòng nhập email hợp lệ (ví dụ: you@company.com).";
  }

  return null;
}

export function categoryLabelValidationMessage(value: string) {
  const normalized = value.trim();

  if (!normalized) {
    return "Vui lòng nhập tên thư mục.";
  }
  if (normalized.length < 2) {
    return "Tên thư mục phải có ít nhất 2 ký tự.";
  }
  if (normalized.length > MAX_CATEGORY_LABEL_LENGTH) {
    return `Tên thư mục không được vượt quá ${MAX_CATEGORY_LABEL_LENGTH} ký tự.`;
  }

  return null;
}

export function flowTitleValidationMessage(value: string) {
  const normalized = value.trim();

  if (!normalized) {
    return "Vui lòng nhập tên tệp.";
  }
  if (normalized.length < 2) {
    return "Tên tệp phải có ít nhất 2 ký tự.";
  }
  if (normalized.length > MAX_FLOW_TITLE_LENGTH) {
    return `Tên tệp không được vượt quá ${MAX_FLOW_TITLE_LENGTH} ký tự.`;
  }

  return null;
}

export function flowUploadValidationMessage(file: File | null) {
  if (!file) {
    return "Vui lòng chọn tệp .archify.";
  }
  if (!file.name.toLowerCase().endsWith(".archify")) {
    return "Tệp phải được tải lên dưới dạng .archify.";
  }
  if (file.size > MAX_FLOW_UPLOAD_BYTES) {
    return "Tệp .archify không được vượt quá 512 MB.";
  }

  return null;
}

export function documentUploadValidationMessage(file: File | null) {
  if (!file) {
    return "Vui lòng chọn tệp PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.";
  }

  const fileName = file.name.toLowerCase();
  const isPdf = fileName.endsWith(".pdf");
  const isMarkdown = fileName.endsWith(".md") || fileName.endsWith(".markdown");
  const isImage = [".png", ".jpg", ".jpeg", ".gif", ".webp"].some((extension) => fileName.endsWith(extension));
  if (!isPdf && !isMarkdown && !isImage) {
    return "Tài liệu phải có định dạng .pdf, .md, .markdown, .png, .jpg, .jpeg, .gif hoặc .webp.";
  }
  if (isMarkdown && file.size > MAX_MARKDOWN_DOCUMENT_BYTES) {
    return "Tệp Markdown không được vượt quá 2 MB.";
  }
  if ((isPdf || isImage) && file.size > MAX_DOCUMENT_UPLOAD_BYTES) {
    return isImage ? "Tệp hình ảnh không được vượt quá 512 MB." : "Tệp PDF không được vượt quá 512 MB.";
  }

  return null;
}

export function backupUploadValidationMessage(file: File | null) {
  if (!file) {
    return "Vui lòng chọn tệp sao lưu .tar, .tar.gz hoặc .tar.gz.enc.";
  }

  const fileName = file.name.toLowerCase();
  const isSupportedBackup =
    fileName.endsWith(".tar.gz.enc") ||
    fileName.endsWith(".tar") ||
    fileName.endsWith(".tar.gz") ||
    fileName.endsWith(".tgz") ||
    fileName.endsWith(".gz");
  if (!isSupportedBackup) {
    return "Tệp sao lưu phải có định dạng .tar, .tar.gz hoặc .tar.gz.enc.";
  }
  if (file.size > MAX_BACKUP_UPLOAD_BYTES) {
    return "Tệp sao lưu không được vượt quá 512 MB.";
  }

  return null;
}
