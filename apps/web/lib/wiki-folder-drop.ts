import { classifyWikiUpload, MAX_WIKI_UPLOAD_BYTES, MAX_MARKDOWN_DOCUMENT_BYTES } from "@/lib/wiki-validation";

export const MAX_FOLDER_DROP_FILES = 200;
export const MAX_FOLDER_DROP_TOTAL_BYTES = MAX_WIKI_UPLOAD_BYTES;
export const MAX_FOLDER_DROP_DEPTH = 6;

export type WikiFolderDropEntry = {
  file: File | null;
  relativePath: string;
  sizeBytes: number;
  fileKind: "archify" | "document" | "unsupported";
  status: "eligible" | "skipped";
  reason?: string;
};

export type WikiFolderDropManifest = {
  rootName: string;
  entries: WikiFolderDropEntry[];
  errors: string[];
  totalBytes: number;
};

export type WikiFolderDropLimits = {
  maxFiles?: number;
  maxTotalBytes?: number;
  maxFileBytes?: number;
  maxDepth?: number;
};

type WikiFileSystemEntry = {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
  file?: (success: (file: File) => void, error?: (error: DOMException) => void) => void;
  createReader?: () => {
    readEntries: (success: (entries: WikiFileSystemEntry[]) => void, error?: (error: DOMException) => void) => void;
  };
};

type DataTransferItemWithEntry = DataTransferItem & {
  webkitGetAsEntry?: () => WikiFileSystemEntry | null;
};

function safePathForReport(value: string) {
  const parts = value.replaceAll("\\", "/").split("/")
    .map((part) => part.replace(/[\0\r\n]/g, "-").trim())
    .filter((part) => part && part !== "." && part !== "..");
  return parts.join("/") || "unknown.archify";
}

function getEntry(item: DataTransferItem) {
  return (item as DataTransferItemWithEntry).webkitGetAsEntry?.() ?? null;
}

function readFileEntry(entry: WikiFileSystemEntry) {
  if (!entry.file) {
    return Promise.reject(new Error("Không thể đọc tệp trong folder."));
  }
  return new Promise<File>((resolve, reject) => {
    entry.file?.(resolve, reject);
  });
}

async function readDirectoryEntries(entry: WikiFileSystemEntry) {
  if (!entry.createReader) {
    throw new Error("Trình duyệt không hỗ trợ đọc folder.");
  }
  const reader = entry.createReader();
  const entries: WikiFileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<WikiFileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) {
      return entries;
    }
    entries.push(...batch);
  }
}

export async function collectWikiFolderDrop(
  items: DataTransferItem[],
  limits: WikiFolderDropLimits = {},
): Promise<WikiFolderDropManifest> {
  const maxFiles = limits.maxFiles ?? MAX_FOLDER_DROP_FILES;
  const maxTotalBytes = limits.maxTotalBytes ?? MAX_FOLDER_DROP_TOTAL_BYTES;
  const maxFileBytes = limits.maxFileBytes ?? MAX_WIKI_UPLOAD_BYTES;
  const maxDepth = limits.maxDepth ?? MAX_FOLDER_DROP_DEPTH;
  const entries: WikiFolderDropEntry[] = [];
  const errors: string[] = [];
  let fileCount = 0;
  let totalBytes = 0;
  let rootName = "Thư mục";
  let traversalStopReason: string | null = null;

  const recordFile = (file: File, relativePath: string) => {
    if (traversalStopReason) {
      return;
    }
    const safeRelativePath = safePathForReport(relativePath);
    const fileName = safeRelativePath.split("/").at(-1) ?? file.name;
    if (fileName === ".DS_Store" || fileName.toLocaleLowerCase("en-US") === "thumbs.db") {
      return;
    }
    fileCount += 1;
    totalBytes += file.size;
    if (fileCount > maxFiles) {
      traversalStopReason = `Thư mục vượt quá ${maxFiles} tệp; hãy chia thư mục thành các phần nhỏ hơn.`;
      errors.push(traversalStopReason);
      return;
    }
    if (totalBytes > maxTotalBytes) {
      const totalLimitLabel = `${Math.floor(maxTotalBytes / (1024 * 1024))} MB`;
      traversalStopReason = `Tổng dung lượng thư mục vượt quá ${totalLimitLabel}; hãy chia thư mục thành các phần nhỏ hơn.`;
      errors.push(traversalStopReason);
      entries.push({
        file: null,
        relativePath: safeRelativePath,
        sizeBytes: file.size,
        status: "skipped",
        fileKind: "unsupported",
        reason: "Tổng dung lượng thư mục vượt quá 512 MB; tệp này đã được bỏ qua.",
      });
      return;
    }

    const kind = classifyWikiUpload(file);
    let reason: string | undefined;
    if (kind === "unsupported") {
      reason = fileName.toLocaleLowerCase("vi").endsWith(".zip")
        ? "Tệp .zip không được nhận; hãy dùng tệp .archify."
        : "Thư mục chỉ nhận tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.";
    } else if (file.size > maxFileBytes) {
      reason = "Tệp trong thư mục không được vượt quá 512 MB.";
    } else if (kind === "document"
      && (fileName.toLocaleLowerCase("en-US").endsWith(".md") || fileName.toLocaleLowerCase("en-US").endsWith(".markdown"))
      && file.size > MAX_MARKDOWN_DOCUMENT_BYTES) {
      reason = "Tệp Markdown không được vượt quá 2 MB.";
    }

    entries.push({
      file: reason ? null : file,
      relativePath: safeRelativePath,
      sizeBytes: file.size,
      fileKind: kind,
      status: reason ? "skipped" : "eligible",
      ...(reason ? { reason } : {}),
    });
  };

  const visit = async (entry: WikiFileSystemEntry, parentPath: string, depth: number): Promise<void> => {
    if (traversalStopReason) {
      return;
    }
    const relativePath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    if (depth === 0) {
      rootName = safePathForReport(entry.name).split("/").at(-1) || rootName;
    }
    if (entry.isDirectory) {
      if (depth >= maxDepth) {
        errors.push(`Đã dừng ở giới hạn độ sâu ${maxDepth}: ${safePathForReport(relativePath)}.`);
        return;
      }
      let children: WikiFileSystemEntry[];
      try {
        children = await readDirectoryEntries(entry);
      } catch {
        errors.push(`Không thể đọc thư mục: ${safePathForReport(relativePath)}.`);
        return;
      }
      for (const child of children) {
        await visit(child, relativePath, depth + 1);
        if (traversalStopReason) {
          return;
        }
      }
      return;
    }
    if (!entry.isFile) {
      errors.push(`Đã bỏ qua mục không phải file: ${safePathForReport(relativePath)}.`);
      return;
    }
    try {
      const file = await readFileEntry(entry);
      recordFile(file, relativePath);
    } catch {
      errors.push(`Không thể đọc tệp: ${safePathForReport(relativePath)}.`);
    }
  };

  for (const item of items) {
    const entry = getEntry(item);
    if (entry) {
      await visit(entry, "", 0);
      continue;
    }
    const file = item.getAsFile();
    if (file) {
      recordFile(file, file.name);
    }
  }

  return { rootName, entries, errors, totalBytes };
}

type FileWithRelativePath = File & { webkitRelativePath?: string };

/** Build the same manifest for a multi-file or webkitdirectory picker. */
export function createWikiFilesDropManifest(
  files: File[],
  limits: WikiFolderDropLimits = {},
): WikiFolderDropManifest {
  const maxFiles = limits.maxFiles ?? MAX_FOLDER_DROP_FILES;
  const maxTotalBytes = limits.maxTotalBytes ?? MAX_FOLDER_DROP_TOTAL_BYTES;
  const maxFileBytes = limits.maxFileBytes ?? MAX_WIKI_UPLOAD_BYTES;
  const entries: WikiFolderDropEntry[] = [];
  const errors: string[] = [];
  let totalBytes = 0;
  let traversalStopReason: string | null = null;
  const relativePaths = files.map((file) => safePathForReport((file as FileWithRelativePath).webkitRelativePath || file.name));
  const rootName = relativePaths.find((relativePath) => relativePath.includes("/"))?.split("/")[0] ?? "Tệp";

  for (const [index, file] of files.entries()) {
    if (traversalStopReason) {
      break;
    }
    const relativePath = relativePaths[index] ?? safePathForReport(file.name);
    const fileName = relativePath.split("/").at(-1) ?? file.name;
    if (fileName === ".DS_Store" || fileName.toLocaleLowerCase("en-US") === "thumbs.db") {
      continue;
    }
    totalBytes += file.size;
    if (index + 1 > maxFiles) {
      traversalStopReason = `Thư mục vượt quá ${maxFiles} tệp; hãy chia thư mục thành các phần nhỏ hơn.`;
      errors.push(traversalStopReason);
      break;
    }
    if (totalBytes > maxTotalBytes) {
      traversalStopReason = `Tổng dung lượng thư mục vượt quá ${Math.floor(maxTotalBytes / (1024 * 1024))} MB; hãy chia thư mục thành các phần nhỏ hơn.`;
      errors.push(traversalStopReason);
      entries.push({
        file: null,
        relativePath,
        sizeBytes: file.size,
        status: "skipped",
        fileKind: "unsupported",
        reason: "Tổng dung lượng thư mục vượt quá 512 MB; tệp này đã được bỏ qua.",
      });
      break;
    }

    const kind = classifyWikiUpload(file);
    let reason: string | undefined;
    if (kind === "unsupported") {
      reason = fileName.toLocaleLowerCase("vi").endsWith(".zip")
        ? "Tệp .zip không được nhận; hãy dùng tệp .archify."
        : "Chỉ nhận tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.";
    } else if (file.size > maxFileBytes) {
      reason = "Tệp không được vượt quá 512 MB.";
    } else if (kind === "document"
      && /\.(md|markdown)$/i.test(fileName)
      && file.size > MAX_MARKDOWN_DOCUMENT_BYTES) {
      reason = "Tệp Markdown không được vượt quá 2 MB.";
    }

    entries.push({
      file: reason ? null : file,
      relativePath,
      sizeBytes: file.size,
      fileKind: kind,
      status: reason ? "skipped" : "eligible",
      ...(reason ? { reason } : {}),
    });
  }

  return { rootName, entries, errors, totalBytes };
}

/** Append another picker or drag-and-drop result to the current upload queue. */
export function appendWikiFilesDropManifest(
  current: WikiFolderDropManifest,
  next: WikiFolderDropManifest,
): WikiFolderDropManifest {
  return {
    rootName: current.rootName || next.rootName || "Tệp",
    entries: [...current.entries, ...next.entries],
    errors: [...current.errors, ...next.errors],
    totalBytes: current.totalBytes + next.totalBytes,
  };
}
