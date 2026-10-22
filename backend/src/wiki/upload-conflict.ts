import { ConflictException } from "@nestjs/common";

export const WIKI_UPLOAD_CONFLICT_CODE = "WIKI_UPLOAD_CONFLICT";

export type WikiUploadConflict = {
  kind: "flow" | "document";
  id: string;
  title: string;
  fileName: string;
  categoryId: string | null;
  folderLabel: string;
  incomingPath?: string;
};

export function uploadConflictException(conflicts: WikiUploadConflict[]) {
  const message = conflicts.length === 1
    ? `File "${conflicts[0].fileName}" đã tồn tại trong ${conflicts[0].folderLabel}.`
    : `${conflicts.length} File đã tồn tại trong Folder đích.`;
  return new ConflictException({
    code: WIKI_UPLOAD_CONFLICT_CODE,
    message,
    conflicts,
  });
}
