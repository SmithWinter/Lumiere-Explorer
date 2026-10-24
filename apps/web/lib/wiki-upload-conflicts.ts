import { ApiRequestError } from "@/lib/wiki-api";
import type { WikiUploadConflict } from "@/lib/wiki-types";

export const WIKI_UPLOAD_CONFLICT_CODE = "WIKI_UPLOAD_CONFLICT";

export function uploadConflictsFromError(error: unknown): WikiUploadConflict[] {
  if (!(error instanceof ApiRequestError) || error.code !== WIKI_UPLOAD_CONFLICT_CODE) {
    return [];
  }
  const conflicts = error.payload && "conflicts" in error.payload
    ? (error.payload as { conflicts?: unknown }).conflicts
    : null;
  if (!Array.isArray(conflicts)) {
    return [];
  }
  return conflicts.filter((conflict): conflict is WikiUploadConflict => {
    if (!conflict || typeof conflict !== "object") {
      return false;
    }
    const candidate = conflict as Partial<WikiUploadConflict>;
    return (candidate.kind === "flow" || candidate.kind === "document")
      && typeof candidate.id === "string"
      && typeof candidate.title === "string"
      && typeof candidate.fileName === "string"
      && (typeof candidate.categoryId === "string" || candidate.categoryId === null)
      && typeof candidate.folderLabel === "string";
  });
}
