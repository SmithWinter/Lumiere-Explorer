"use client";

import { WikiConfirmModal, type WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { useState } from "react";

import { useAdminActions } from "./hooks/use-admin-actions";
import { useFocusReturn } from "./hooks/use-focus-return";
import { AdminCommandView } from "./parts/admin-command-view";
import type { AdminCommandCenterProps } from "./types";

export function AdminCommandCenter({
  data,
  session,
  command,
  onCommandChange,
  onSessionEnded,
  onFolderUploadCompleted,
  onTrashStateChange,
  presentation = "modal",
}: AdminCommandCenterProps) {
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<WikiConfirmRequest | null>(null);
  const page = presentation === "page";

  useFocusReturn(command, page);

  const selectedCategory = command?.type === "edit-category"
    ? data.categories.find((category) => category.id === command.categoryId) ?? null
    : null;
  const selectedFlow = command?.type === "edit-flow"
    ? data.flows.find((flow) => flow.id === command.flowId) ?? null
    : null;
  const selectedDocument = command?.type === "edit-document"
    ? data.documents.find((document) => document.id === command.documentId) ?? null
    : null;

  const admin = useAdminActions(
    { session, setWorkspaceBusy, setConfirmRequest, onCommandChange, onSessionEnded },
    { selectedFlowId: selectedFlow?.id, usersEnabled: command?.type === "users" },
  );

  const confirmModal = <WikiConfirmModal request={confirmRequest} onCancel={() => setConfirmRequest(null)} />;

  if (!command) {
    return confirmModal;
  }

  return (
    <AdminCommandView
      command={command}
      data={data}
      session={session}
      page={page}
      confirmModal={confirmModal}
      workspaceBusy={workspaceBusy}
      selectedCategory={selectedCategory}
      selectedFlow={selectedFlow}
      selectedDocument={selectedDocument}
      onCommandChange={onCommandChange}
      onSessionEnded={onSessionEnded}
      onFolderUploadCompleted={onFolderUploadCompleted}
      onTrashStateChange={onTrashStateChange}
      admin={admin}
    />
  );
}
