import { BackupExportModal } from "@/components/wiki-admin/backup-export-modal";
import { BackupRestoreModal } from "@/components/wiki-admin/backup-restore-modal";
import { AuditLogModal } from "@/components/wiki-admin/audit-log-modal";
import { CategoryCreateModal } from "@/components/wiki-admin/category-create-modal";
import { CategoryEditModal } from "@/components/wiki-admin/category-edit-modal";
import { FlowDetailsModal } from "@/components/wiki-admin/flow-details-modal";
import { FileUploadCommandModal } from "@/components/wiki-admin/file-upload-command-modal";
import { TrashModal } from "@/components/wiki-admin/trash-modal";
import { DocumentCommandModal } from "@/components/wiki-admin/document-command-modal";
import { UserManagementModal } from "@/components/wiki-admin/user-management-modal";
import { categoryLabel } from "@/lib/wiki-formatters";
import { invalidateWikiWorkspaceCache, invalidateWikiSearchCache } from "@/lib/wiki-queries";
import type { WikiTrashData } from "@/lib/wiki-types";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import type { UploadedFlow, WikiCategory, WikiDocument } from "@/lib/wiki-types";
import type { AdminActions } from "../hooks/use-admin-actions";
import type { AdminCommandCenterProps, WikiAdminCommandRequest } from "../types";

type AdminCommandViewProps = Pick<AdminCommandCenterProps, "data" | "session" | "onCommandChange" | "onSessionEnded" | "onFolderUploadCompleted" | "onTrashStateChange"> & {
  command: WikiAdminCommandRequest;
  page: boolean;
  confirmModal: ReactNode;
  workspaceBusy: boolean;
  selectedCategory: WikiCategory | null;
  selectedFlow: UploadedFlow | null;
  selectedDocument: WikiDocument | null;
  admin: AdminActions;
};

/** The modal or page for the active admin command. */
export function AdminCommandView({
  command,
  data,
  session,
  page,
  confirmModal,
  workspaceBusy,
  selectedCategory,
  selectedFlow,
  selectedDocument,
  onCommandChange,
  onSessionEnded,
  onFolderUploadCompleted,
  onTrashStateChange,
  admin,
}: AdminCommandViewProps) {
  const queryClient = useQueryClient();
  const { categoryEditBusy, handleCreateCategory, handleUpdateCategory, handleInspectFlow, handleSubmitUploadedFile, replacementFile, setReplacementFile, replacementInputRef, replacementTransfer, cancelReplacementTransfer, handleUpdateFlowDetails, handleUpdateFlow, handleSaveDocument, managedUsers, usersLoading, handleCreateUser, handleRoleChange, handleDeleteUser, handleExportBackup, handleRestoreSuccess } = admin;

  if (command.type === "create-category") {
    return (
      <>
        <CategoryCreateModal
          initialParentId={command.parentId}
          parentLabel={categoryLabel(data.categories, command.parentId)}
          workspaceBusy={workspaceBusy}
          onClose={() => onCommandChange(null)}
          onSave={handleCreateCategory}
        />
        {confirmModal}
      </>
    );
  }

  if (command.type === "edit-category") {
    return (
      <>
        {selectedCategory ? (
          <CategoryEditModal
            category={selectedCategory}
            workspaceBusy={categoryEditBusy}
            onClose={() => onCommandChange(null)}
            onSave={(details) => void handleUpdateCategory(selectedCategory, details)}
          />
        ) : null}
        {confirmModal}
      </>
    );
  }

  if (command.type === "upload-file" || command.type === "upload-flow") {
    return (
      <>
        <FileUploadCommandModal
          destinationCategoryId={command.categoryId}
          destinationLabel={categoryLabel(data.categories, command.categoryId)}
          initialFile={"file" in command ? command.file ?? null : null}
          initialManifest={command.type === "upload-file" ? command.manifest ?? null : null}
          workspaceBusy={workspaceBusy}
          onClose={() => onCommandChange(null)}
          onInspect={handleInspectFlow}
          onSubmit={handleSubmitUploadedFile}
          onFolderCompleted={onFolderUploadCompleted}
          onUnauthorized={onSessionEnded}
        />
        {confirmModal}
      </>
    );
  }

  if (command.type === "edit-flow") {
    return (
      <>
        {selectedFlow ? (
          <FlowDetailsModal
            flow={selectedFlow}
            categories={data.categories}
            workspaceBusy={workspaceBusy}
            replacementFile={replacementFile}
            replacementInputRef={replacementInputRef}
            replacementTransfer={replacementTransfer}
            onCancelReplacementTransfer={cancelReplacementTransfer}
            onClose={() => onCommandChange(null)}
            onSaveDetails={(details) => handleUpdateFlowDetails(selectedFlow, details)}
            onReplacementFileChange={setReplacementFile}
            onUpdate={() => replacementFile ? handleUpdateFlow(selectedFlow, replacementFile) : undefined}
            onOpenAudit={() => onCommandChange({ type: "audit", entityKind: "flow", entityId: selectedFlow.id, label: selectedFlow.title })}
          />
        ) : null}
        {confirmModal}
      </>
    );
  }

  if (command.type === "edit-document") {
    return (
      <>
        {selectedDocument ? (
          <DocumentCommandModal
            document={selectedDocument}
            categories={data.categories}
            workspaceBusy={workspaceBusy}
            onClose={() => onCommandChange(null)}
            onSave={(details) => void handleSaveDocument(selectedDocument, details)}
            onOpenAudit={() => onCommandChange({ type: "audit", entityKind: "document", entityId: selectedDocument.id, label: selectedDocument.title })}
          />
        ) : null}
        {confirmModal}
      </>
    );
  }

  if (command.type === "audit") {
    return (
      <AuditLogModal
        entityKind={command.entityKind}
        entityId={command.entityId}
        label={command.label}
        onClose={() => onCommandChange(null)}
        page={page}
      />
    );
  }

  if (command.type === "users") {
    return (
      <>
        <UserManagementModal
          users={managedUsers}
          loading={usersLoading}
          workspaceBusy={workspaceBusy}
          currentUserId={session.id}
          onClose={() => onCommandChange(null)}
          onCreate={handleCreateUser}
          onRoleChange={handleRoleChange}
          onDelete={handleDeleteUser}
          page={page}
        />
        {confirmModal}
      </>
    );
  }

  if (command.type === "backup") {
    return (
      <BackupExportModal
        data={data}
        workspaceBusy={workspaceBusy}
        onClose={() => onCommandChange(null)}
        onExport={handleExportBackup}
        page={page}
      />
    );
  }

  if (command.type === "trash") {
    return (
      <TrashModal
        onClose={() => onCommandChange(null)}
        onChanged={(trash: WikiTrashData) => {
          onTrashStateChange?.(trash.categories.length + trash.flows.length + trash.documents.length > 0);
          void invalidateWikiWorkspaceCache(queryClient, "active");
          void invalidateWikiSearchCache(queryClient);
        }}
        onUnauthorized={onSessionEnded}
        page={page}
      />
    );
  }

  return (
    <BackupRestoreModal
      currentData={data}
      onClose={() => onCommandChange(null)}
      onSuccess={handleRestoreSuccess}
      onUnauthorized={onSessionEnded}
      page={page}
    />
  );
}
