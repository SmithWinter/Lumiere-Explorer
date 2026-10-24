"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import { useWikiWorkspaceQuery } from "@/lib/wiki-queries";
import { getPasteBlockedReason } from "@/lib/wiki-paste";
import type { WikiReaderTarget, WikiUser } from "@/lib/wiki-types";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";
import { AdminCommandCenter, type WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import { DocumentReader } from "@/components/document-reader";
import { AuthCard } from "@/components/wiki-workspace/auth-card";
import { useLogout, useReturnToLogin } from "@/components/wiki-workspace/hooks/use-session-end";
import { useAdminCommands } from "@/components/wiki-workspace/hooks/use-admin-commands";
import { useDirectorySummary } from "@/components/wiki-workspace/hooks/use-directory-summary";
import { useSelectionPrune } from "@/components/wiki-workspace/hooks/use-selection-prune";
import { useSessionBootstrap, type AuthStatus } from "@/components/wiki-workspace/hooks/use-session-bootstrap";
import { useUploadDrop } from "@/components/wiki-workspace/hooks/use-upload-drop";
import { useWorkspaceRefresh } from "@/components/wiki-workspace/hooks/use-workspace-refresh";
import { WorkspaceDesktopView } from "@/components/wiki-workspace/parts/workspace-desktop-view";
import { WorkspaceExplorerContent } from "@/components/wiki-workspace/parts/workspace-explorer-content";
import { WorkspaceProfileView } from "@/components/wiki-workspace/parts/workspace-profile-view";
import { useAdminDeepLink } from "@/components/wiki-workspace/hooks/use-admin-deep-link";
import { useOtpLogin } from "@/components/wiki-workspace/hooks/use-otp-login";
import { useSessionMonitor } from "@/components/wiki-workspace/hooks/use-session-monitor";
import { useWorkspaceClipboard } from "@/components/wiki-workspace/hooks/use-workspace-clipboard";
import { useWorkspaceDeletion } from "@/components/wiki-workspace/hooks/use-workspace-deletion";
import { useWorkspaceSearch } from "@/components/wiki-workspace/hooks/use-workspace-search";
import { WikiFlowDirectory } from "@/components/wiki-workspace/flow-directory";
import { UploadedFlowReader } from "@/components/uploaded-flow-reader";
import { WikiConfirmModal, type WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import { WikiBrandLoader } from "@/components/wiki-brand-loader";

type WikiWorkspaceProps = {
  mode?: "explorer" | "login" | "profile";
};

export function WikiWorkspace({ mode = "explorer" }: WikiWorkspaceProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<WikiUser | null>(null);
  const isAdmin = session?.role === "admin";
  const workspaceQuery = useWikiWorkspaceQuery(Boolean(session) && mode !== "login");
  const {
    email,
    setEmail,
    otp,
    setOtp,
    otpRequested,
    authBusy,
    resendSecondsRemaining,
    handleRequestOtp,
    handleResendOtp,
    handleVerifyOtp,
    handleBackToEmail,
    resetOtp,
  } = useOtpLogin({
    onAuthenticated: (user) => {
      if (mode === "login") {
        router.replace("/explorer");
      } else {
        setSession(user);
      }
    },
    // returnToLogin is declared below and only runs from event handlers, after render.
    onSessionEnded: (message) => returnToLogin(message),
  });
  const [adminCommand, setAdminCommand] = useState<WikiAdminCommandRequest | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [totpOpenKey, setTotpOpenKey] = useState(0);
  const [readerTarget, setReaderTarget] = useState<WikiReaderTarget | null>(null);
  const [hasTrashItems, setHasTrashItems] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<WikiConfirmRequest | null>(null);
  const [directoryMutationBusy, setDirectoryMutationBusy] = useState(false);
  const data = workspaceQuery.data ?? null;
  const query = useWikiWorkspaceStore((state) => state.query);
  const setQuery = useWikiWorkspaceStore((state) => state.setQuery);
  const selectedCategoryId = useWikiWorkspaceStore((state) => state.selectedCategoryId);
  const navigateToCategory = useWikiWorkspaceStore((state) => state.navigateToCategory);
  const clipboard = useWikiWorkspaceStore((state) => state.clipboard);
  const hasClipboardItems = Boolean(clipboard?.items.length);
  const getPasteBlockedReasonForDestination = (destinationCategoryId: string | null) =>
    data && hasClipboardItems && clipboard
      ? getPasteBlockedReason(data, clipboard, destinationCategoryId)
      : null;

  const returnToLogin = useReturnToLogin({
    setSession,
    setAdminCommand,
    setSettingsOpen,
    setReaderTarget,
    setHasTrashItems,
    setConfirmRequest,
    resetOtp,
  });

  const readerOpenKey = readerTarget ? `${readerTarget.kind}:${readerTarget.id}` : null;
  const readerContent = readerTarget?.kind === "document"
    ? <DocumentReader documentId={readerTarget.id} embedded />
    : readerTarget?.kind === "flow"
      ? <UploadedFlowReader flowId={readerTarget.id} embedded />
      : null;

  const { refreshWorkspace, refreshTrashState } = useWorkspaceRefresh({ session, isAdmin, mode, returnToLogin, setHasTrashItems });

  useSessionBootstrap({ mode, authStatus, session, setAuthStatus, setSession, returnToLogin });

  useEffect(() => {
    if (!workspaceQuery.error) {
      return;
    }
    if (isUnauthorizedError(workspaceQuery.error)) {
      returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      return;
    }
    showWikiToast(wikiErrorMessage(workspaceQuery.error, "Không thể tải dữ liệu Lumiere Explorer."));
  }, [returnToLogin, workspaceQuery.error]);

  useSessionMonitor({ session, returnToLogin, refreshWorkspace });

  const { normalizedQuery, searchResults, searchQuery, searchItems, nextSearchPage } = useWorkspaceSearch({
    query,
    data,
    enabled: Boolean(session) && mode === "explorer",
  });
  const directorySummary = useDirectorySummary({ data, selectedCategoryId, normalizedQuery, searchResults, searchQuery });

  useSelectionPrune(data);

  const { handleCopySelection, handleCutSelection, handlePaste } = useWorkspaceClipboard({
    data,
    isAdmin,
    directoryMutationBusy,
    setDirectoryMutationBusy,
    confirmRequest,
    setConfirmRequest,
    returnToLogin,
  });

  const { handleDeleteSelection, handleDeleteCategory, handleDeleteFlow, handleDeleteDocument } = useWorkspaceDeletion({
    data,
    isAdmin,
    directoryMutationBusy,
    setDirectoryMutationBusy,
    setConfirmRequest,
    setHasTrashItems,
    returnToLogin,
  });

  useAdminDeepLink({ session, data, isAdmin, onCommand: setAdminCommand });

  const { handleAdminCommand, handleDesktopCommand, isSettingsCommand } = useAdminCommands({
    isAdmin,
    adminCommand,
    setAdminCommand,
    refreshTrashState,
  });

  const { handleDocumentFileDrop, handleFolderDrop, handleFolderUploadCompleted } = useUploadDrop({
    isAdmin,
    setAdminCommand,
    refreshWorkspace,
  });

  const handleLogout = useLogout({ returnToLogin, setEmail });

  const renderContent = () => {
    const workspaceNeedsInitialLoad = mode !== "login" && Boolean(session) && workspaceQuery.isPending && !data;
    if (authStatus === "loading" || workspaceNeedsInitialLoad || (mode === "login" && Boolean(session))) {
      return <WorkspaceLoadingScreen label={authStatus === "loading" ? "Đang mở Lumiere Explorer..." : "Đang tải dữ liệu Lumiere Explorer..."} />;
    }

    if (!session) {
      return (
        <AuthCard
          email={email}
          setEmail={setEmail}
          otp={otp}
          setOtp={setOtp}
          otpRequested={otpRequested}
          busy={authBusy}
          resendSecondsRemaining={resendSecondsRemaining}
          onRequestOtp={handleRequestOtp}
          onVerifyOtp={handleVerifyOtp}
          onResendOtp={handleResendOtp}
          onBack={handleBackToEmail}
        />
      );
    }

    if (workspaceQuery.isError && !data) {
      return <WorkspaceErrorScreen onRetry={() => void refreshWorkspace()} />;
    }

    return (
      <div className={`wiki-app-shell${mode === "explorer" ? " wiki-app-shell-desktop" : ""}`}>
        {mode === "profile" ? (
          <WorkspaceProfileView
            data={data!}
            session={session}
            isAdmin={isAdmin}
            adminCommand={adminCommand}
            onAdminCommand={handleAdminCommand}
            onAdminCommandChange={setAdminCommand}
            onSessionChange={setSession}
            onSessionEnded={returnToLogin}
            onLogout={() => void handleLogout()}
          />
        ) : (
          <WorkspaceDesktopView
            session={session}
            data={data!}
            isAdmin={isAdmin}
            hasTrashItems={hasTrashItems}
            adminCommand={adminCommand}
            setAdminCommand={setAdminCommand}
            setSession={setSession}
            returnToLogin={returnToLogin}
            setSettingsOpen={setSettingsOpen}
            isSettingsCommand={isSettingsCommand}
            onAdminCommand={handleAdminCommand}
            onDesktopCommand={handleDesktopCommand}
            onLogout={() => void handleLogout()}
            readerContent={readerContent}
            readerOpenKey={readerOpenKey}
            setReaderTarget={setReaderTarget}
            totpOpenKey={totpOpenKey}
            setTotpOpenKey={setTotpOpenKey}
          >
            <WorkspaceExplorerContent
              data={data!}
              session={session}
              adminCommand={adminCommand}
              setAdminCommand={setAdminCommand}
              returnToLogin={returnToLogin}
              onFolderUploadCompleted={handleFolderUploadCompleted}
              setHasTrashItems={setHasTrashItems}
              directory={
                <WikiFlowDirectory
                  categories={data?.categories ?? []}
                  uploadedFlows={data?.flows ?? []}
                  documents={data?.documents ?? []}
                  query={query}
                  directorySummary={directorySummary}
                  onQueryChange={setQuery}
                  searchResults={searchResults}
                  searchLoading={Boolean(normalizedQuery) && (searchQuery.isLoading || searchQuery.isFetching)}
                  searchError={searchQuery.error ? wikiErrorMessage(searchQuery.error, "Không thể tìm theo tên file.") : null}
                  searchHasMore={Boolean(searchQuery.data && searchItems.length < searchQuery.data.total)}
                  onSearchPageNext={nextSearchPage}
                  isAdmin={isAdmin}
                  onSelectCategory={navigateToCategory}
                  onAdminCommand={handleAdminCommand}
                  onFilesDrop={handleDocumentFileDrop}
                  onFolderDrop={handleFolderDrop}
                  onDeleteCategory={handleDeleteCategory}
                  onDeleteFlow={handleDeleteFlow}
                  onDeleteDocument={handleDeleteDocument}
                  onCopySelection={handleCopySelection}
                  onCutSelection={handleCutSelection}
                  onPaste={(destinationCategoryId) => void handlePaste(destinationCategoryId)}
                  pasteBlockedReasonForDestination={getPasteBlockedReasonForDestination}
                  onDeleteSelection={handleDeleteSelection}
                  onOpenReader={setReaderTarget}
                />
              }
            />
          </WorkspaceDesktopView>
        )}

        {isAdmin && data && mode !== "profile" && adminCommand?.type !== "trash" && !(settingsOpen && isSettingsCommand) ? (
          <AdminCommandCenter
            data={data}
            session={session}
            command={adminCommand}
            onCommandChange={setAdminCommand}
            onSessionEnded={returnToLogin}
            onFolderUploadCompleted={handleFolderUploadCompleted}
            onTrashStateChange={setHasTrashItems}
          />
        ) : null}

        <WikiConfirmModal request={confirmRequest} onCancel={() => setConfirmRequest(null)} />

      </div>
    );
  };

  return (
    <main className="wiki-root-page">
      {renderContent()}
    </main>
  );
}

function WorkspaceLoadingScreen({ label }: { label: string }) {
  return <div className="wiki-loading-screen"><WikiBrandLoader label={label} /></div>;
}

function WorkspaceErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="wiki-loading-screen">
      <p>Không thể tải dữ liệu Lumiere Explorer.</p>
      <button className="wiki-primary-button" type="button" onClick={onRetry}>Thử lại</button>
    </div>
  );
}
