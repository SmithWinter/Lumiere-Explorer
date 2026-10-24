import type { WikiToastTone } from "@/lib/wiki-notifications";
import type { WikiAuditEntityKind, WikiApiData, WikiUser } from "@/lib/wiki-types";
import type { WikiFolderDropManifest } from "@/lib/wiki-folder-drop";
import type { FolderUploadProgress } from "@/lib/wiki-folder-upload";
import type { WikiConfirmRequest } from "@/components/wiki-confirm-modal";

export type WikiAdminCommandRequest =
  | { type: "create-category"; parentId: string | null }
  | { type: "edit-category"; categoryId: string }
  | { type: "upload-file"; categoryId: string | null; file?: File; manifest?: WikiFolderDropManifest }
  | { type: "upload-flow"; categoryId: string | null; file?: File }
  | { type: "edit-flow"; flowId: string }
  | { type: "edit-document"; documentId: string }
  | { type: "users" }
  | { type: "backup" }
  | { type: "restore" }
  | { type: "trash" }
  | { type: "audit"; entityKind?: WikiAuditEntityKind; entityId?: string; label?: string };

export type AdminCommandCenterProps = {
  data: WikiApiData;
  session: WikiUser;
  command: WikiAdminCommandRequest | null;
  onCommandChange: (command: WikiAdminCommandRequest | null) => void;
  onSessionEnded: (message: string, tone?: WikiToastTone) => void;
  onFolderUploadCompleted: (progress: FolderUploadProgress) => void;
  onTrashStateChange?: (hasItems: boolean) => void;
  presentation?: "modal" | "page";
};

/** What every group of admin actions needs from the command center. */
export type AdminActionContext = {
  session: WikiUser;
  setWorkspaceBusy: (busy: boolean) => void;
  setConfirmRequest: (request: WikiConfirmRequest | null) => void;
  onCommandChange: (command: WikiAdminCommandRequest | null) => void;
  onSessionEnded: (message: string, tone?: WikiToastTone) => void;
};

/** Title, folder and file chosen for one Archify upload. */
export type UploadFlowDetails = {
  title: string;
  categoryId: string | null;
  file: File;
  /** The finished resumable upload of `file`. */
  uploadId: string;
};
