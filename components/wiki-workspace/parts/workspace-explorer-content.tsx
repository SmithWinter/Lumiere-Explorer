import type { Dispatch, ReactNode, SetStateAction } from "react";

import type { FolderUploadProgress } from "@/lib/wiki-folder-upload";
import type { WikiApiData, WikiUser } from "@/lib/wiki-types";
import { AdminCommandCenter, type WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";

type WorkspaceExplorerContentProps = {
  data: WikiApiData;
  session: WikiUser;
  adminCommand: WikiAdminCommandRequest | null;
  setAdminCommand: Dispatch<SetStateAction<WikiAdminCommandRequest | null>>;
  returnToLogin: (message?: string) => void;
  onFolderUploadCompleted: (progress: FolderUploadProgress) => void;
  setHasTrashItems: Dispatch<SetStateAction<boolean>>;
  directory: ReactNode;
};

/** The Finder window body: the Trash page for the trash command, the directory otherwise. */
export function WorkspaceExplorerContent({
  data,
  session,
  adminCommand,
  setAdminCommand,
  returnToLogin,
  onFolderUploadCompleted,
  setHasTrashItems,
  directory,
}: WorkspaceExplorerContentProps) {
  return (
    <div className="mac-finder-content">
      <div className="wiki-tree-home-layout">
        <main className="wiki-app-main">
          {adminCommand?.type === "trash" ? (
            <>
              <section className="wiki-explorer-tool-content" aria-label="Nội dung Thùng rác">
                <AdminCommandCenter
                  data={data}
                  session={session}
                  command={adminCommand}
                  onCommandChange={setAdminCommand}
                  onSessionEnded={returnToLogin}
                  onFolderUploadCompleted={onFolderUploadCompleted}
                  onTrashStateChange={setHasTrashItems}
                  presentation="page"
                />
              </section>
            </>
          ) : (
            <>
              <section className="wiki-content-section" aria-labelledby="directory-title">
                {directory}
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
