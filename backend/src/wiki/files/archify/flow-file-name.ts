import path from "node:path";

export const ARCHIFY_FILE_EXTENSION = ".archify";
export const LEGACY_FLOW_FILE_EXTENSION = ".zip";

function normalizedBaseName(fileName: string) {
  return path.basename(fileName.trim().replaceAll("\\", "/"));
}

export function isSupportedArchifyUploadName(fileName: string) {
  return normalizedBaseName(fileName).toLocaleLowerCase("en-US").endsWith(ARCHIFY_FILE_EXTENSION);
}

export function isSupportedFlowStorageKey(storageKey: string) {
  const baseName = normalizedBaseName(storageKey);
  if (baseName !== storageKey || baseName.includes("\\") || baseName.includes("..")) {
    return false;
  }
  const lowerCaseName = baseName.toLocaleLowerCase("en-US");
  return lowerCaseName.endsWith(ARCHIFY_FILE_EXTENSION) || lowerCaseName.endsWith(LEGACY_FLOW_FILE_EXTENSION);
}

export function safeArchifyFileName(fileName: string) {
  const baseName = normalizedBaseName(fileName).replace(/[\0\r\n]/g, "-").trim();
  const lowerCaseName = baseName.toLocaleLowerCase("en-US");
  if (!lowerCaseName.endsWith(ARCHIFY_FILE_EXTENSION)) {
    return null;
  }

  const stem = baseName.slice(0, -ARCHIFY_FILE_EXTENSION.length).trim() || "flow";
  return `${stem}${ARCHIFY_FILE_EXTENSION}`;
}
