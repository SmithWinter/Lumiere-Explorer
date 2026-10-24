import Image from "next/image";
import Link from "next/link";
import { UserCircle } from "@phosphor-icons/react";

import { apiUrl } from "@/lib/wiki-api";
import type { WikiApiData, WikiUser } from "@/lib/wiki-types";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import { WikiProfilePage } from "@/components/wiki-profile-page";

type WorkspaceProfileViewProps = {
  data: WikiApiData;
  session: WikiUser;
  isAdmin: boolean;
  adminCommand: WikiAdminCommandRequest | null;
  onAdminCommand: (command: WikiAdminCommandRequest) => void;
  onAdminCommandChange: (command: WikiAdminCommandRequest | null) => void;
  onSessionChange: (session: WikiUser) => void;
  onSessionEnded: (message?: string) => void;
  onLogout: () => void;
};

/** The standalone /profile page: a slim top bar and the profile editor. */
export function WorkspaceProfileView({
  data,
  session,
  isAdmin,
  adminCommand,
  onAdminCommand,
  onAdminCommandChange,
  onSessionChange,
  onSessionEnded,
  onLogout,
}: WorkspaceProfileViewProps) {
  return (
    <>
      <header className="wiki-app-topbar">
        <Link className="wiki-app-brand" href="/explorer" aria-label="Lumiere Explorer">
          <Image className="wiki-app-avatar" src="/lumiere-explorer-icon.png" alt="Lumiere Explorer" width={52} height={52} priority />
          <span><strong>Lumiere</strong><small>Explorer</small></span>
        </Link>
        <div className="wiki-app-user">
          <Link
            className="wiki-profile-trigger"
            href="/profile"
            aria-label={`Mở hồ sơ người dùng ${session.displayName}`}
          >
            <span className="wiki-profile-trigger-copy">
              <strong>{session.displayName}</strong>
            </span>
            {session.avatarUrl ? <img className="wiki-profile-trigger-avatar" src={apiUrl(session.avatarUrl)} alt="" /> : <UserCircle size={28} weight="duotone" aria-hidden="true" />}
          </Link>
        </div>
      </header>
      <WikiProfilePage
        data={data}
        session={session}
        isAdmin={isAdmin}
        adminCommand={adminCommand}
        onAdminCommand={onAdminCommand}
        onAdminCommandChange={onAdminCommandChange}
        onSessionChange={onSessionChange}
        onSessionEnded={onSessionEnded}
        onLogout={onLogout}
      />
    </>
  );
}
