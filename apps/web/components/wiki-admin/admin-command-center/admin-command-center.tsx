"use client";

import { useState, useEffect, useRef } from "react";

import { WikiConfirmModal, type WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { useAdminActions } from "./hooks/use-admin-actions";
import { AdminCommandView } from "./parts/admin-command-view";
import type { AdminCommandCenterProps, WikiAdminCommandRequest } from "./types";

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

/** Returns keyboard focus to the element that opened a modal command once it closes. */
function useFocusReturn(command: WikiAdminCommandRequest | null, page: boolean) {
  const focusReturnRef = useRef<HTMLElement | null>(null);
  const commandKey = command ? JSON.stringify(command) : "closed";

  useEffect(() => {
    if (commandKey === "closed" || page) {
      return undefined;
    }

    focusReturnRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      const target = focusReturnRef.current;
      if (target?.isConnected) {
        window.setTimeout(() => target.focus(), 0);
      }
    };
  }, [commandKey, page]);
}
