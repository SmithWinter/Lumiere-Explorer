import { useBackupActions } from "./use-backup-actions";
import { useCategoryActions } from "./use-category-actions";
import { useDocumentActions } from "./use-document-actions";
import { useFileUploadActions } from "./use-file-upload-actions";
import { useFlowActions } from "./use-flow-actions";
import { useUserActions } from "./use-user-actions";
import type { AdminActionContext } from "../types";

type AdminActionsOptions = {
  selectedFlowId: string | undefined;
  usersEnabled: boolean;
};

/** Every admin action and its local state, grouped by what it manages. */
export function useAdminActions(context: AdminActionContext, { selectedFlowId, usersEnabled }: AdminActionsOptions) {
  const category = useCategoryActions(context);
  const flow = useFlowActions(context, selectedFlowId);
  const document = useDocumentActions(context);
  const upload = useFileUploadActions({
    handleSubmitFlow: flow.handleSubmitFlow,
    handleUploadDocument: document.handleUploadDocument,
  });
  const users = useUserActions(context, usersEnabled);
  const backup = useBackupActions(context);

  return { ...category, ...flow, ...document, ...upload, ...users, ...backup };
}

export type AdminActions = ReturnType<typeof useAdminActions>;
