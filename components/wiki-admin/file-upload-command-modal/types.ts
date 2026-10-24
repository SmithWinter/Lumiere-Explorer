import type { DragEvent as ReactDragEvent, FormEvent } from "react";

import type { FolderUploadProgress } from "@/lib/wiki-folder-upload";
import type { WikiFolderDropManifest } from "@/lib/wiki-folder-drop";
import type { FlowUploadInspection, UploadedFlow, WikiDocument } from "@/lib/wiki-types";

export type InspectionState =
  | { status: "valid"; result: FlowUploadInspection }
  | { status: "invalid"; message: string }
  | null;

export type UnifiedUploadDetails = {
  title: string;
  categoryId: string | null;
  file: File;
  /** The finished resumable upload of `file`; the server reads the content from it. */
  uploadId: string;
};

export type UnifiedUploadResult =
  | { kind: "flow"; item: UploadedFlow }
  | { kind: "document"; item: WikiDocument };

export type FileUploadCommandModalProps = {
  destinationCategoryId: string | null;
  destinationLabel: string;
  initialFile: File | null;
  initialManifest: WikiFolderDropManifest | null;
  workspaceBusy: boolean;
  onClose: () => void;
  onInspect: (uploadId: string) => Promise<FlowUploadInspection | null>;
  onSubmit: (details: UnifiedUploadDetails, overwrite?: boolean) => Promise<UnifiedUploadResult | null>;
  onFolderCompleted: (progress: FolderUploadProgress) => void;
  onUnauthorized: (message: string) => void;
};

export type PreviewFile = {
  file: File;
  label: string;
};

/** The user actions of the dialog, produced by the hooks and handed to the views. */
export type UploadHandlers = {
  chooseFiles: (files: File[]) => void;
  handleDrop: (event: ReactDragEvent<HTMLDivElement>) => void;
  handlePreview: (file: File, label?: string) => Promise<void>;
  startBatchUpload: (overwrite?: boolean) => Promise<void>;
  submitSingle: (event?: FormEvent<HTMLFormElement>) => Promise<void>;
  clearSingleFile: () => void;
  resetSelection: () => void;
  /** Stops the running upload and drops the file it belongs to. */
  cancelTransfer: () => void;
};
