import { ClipboardText } from "@phosphor-icons/react";

import { AdminCommandCenter, type WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import type { WikiApiData, WikiUser } from "@/lib/wiki-types";
import type { ProfileAdminAction } from "../lib/profile-admin-actions";
import type { ProfileAdminCommand } from "../types";

type ProfileAdminContentProps = {
  data: WikiApiData;
  session: WikiUser;
  presentation: "page" | "settings";
  activeProfileCommand: ProfileAdminCommand | null;
  activeProfileAction: ProfileAdminAction | null;
  handleProfileCommandChange: (command: WikiAdminCommandRequest | null) => void;
  onSessionEnded: (message: string) => void;
};

export function ProfileAdminContent({
  data,
  session,
  presentation,
  activeProfileCommand,
  activeProfileAction,
  handleProfileCommandChange,
  onSessionEnded,
}: ProfileAdminContentProps) {
  return (
    activeProfileCommand ? (
      <section
        className="wiki-profile-admin-content"
        aria-labelledby={presentation === "page" ? "wiki-profile-admin-title" : undefined}
        aria-label={presentation === "settings" ? activeProfileAction?.label ?? "Công cụ quản trị" : undefined}
      >
        {presentation === "page" ? (
          <div className="wiki-profile-card-heading">
            <div>
              <p className="wiki-eyebrow">Quản trị không gian làm việc</p>
              <h2 id="wiki-profile-admin-title">{activeProfileAction?.label ?? "Công cụ quản trị"}</h2>
              <p className="wiki-profile-content-description">{activeProfileAction?.description ?? "Thao tác trên không gian làm việc."}</p>
            </div>
          </div>
        ) : null}
        <div className="wiki-profile-admin-panel" role="tabpanel" aria-label={`Bảng ${activeProfileCommand.type}`}>
          <AdminCommandCenter
            data={data}
            session={session}
            command={activeProfileCommand}
            onCommandChange={handleProfileCommandChange}
            onSessionEnded={onSessionEnded}
            onFolderUploadCompleted={() => undefined}
            presentation="page"
          />
        </div>
      </section>
    ) : (
      <section className="wiki-profile-card wiki-profile-content-panel wiki-profile-admin-empty" aria-live="polite">
        <ClipboardText size={24} weight="duotone" aria-hidden="true" />
        <strong>Chọn một công cụ quản trị</strong>
        <span>Các công cụ không gian làm việc sẽ hiển thị ở đây mà không rời trang Cài đặt.</span>
      </section>
    )
  );
}
