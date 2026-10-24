"use client";

import { ArrowLeft } from "@phosphor-icons/react";
import Link from "next/link";

import { useProfileForm } from "./hooks/use-profile-form";
import { useProfileSections } from "./hooks/use-profile-sections";
import { ProfileAdminContent } from "./parts/profile-admin-content";
import { ProfileEditor } from "./parts/profile-editor";
import { ProfileSidebar } from "./parts/profile-sidebar";
import type { WikiProfilePageProps } from "./types";

export function WikiProfilePage({
  data,
  session,
  isAdmin,
  adminCommand,
  onAdminCommand,
  onAdminCommandChange,
  onSessionChange,
  onSessionEnded,
  onLogout,
  presentation = "page",
}: WikiProfilePageProps) {
  const form = useProfileForm({ session, onSessionChange, onSessionEnded });
  const {
    selectedSection,
    activeProfileCommand,
    activeProfileAction,
    selectAdminCommand,
    selectProfile,
    handleProfileCommandChange,
  } = useProfileSections({ adminCommand, onAdminCommand, onAdminCommandChange });

  return (
    <main className={`wiki-profile-page wiki-app-main${presentation === "settings" ? " wiki-profile-page-settings" : ""}`}>
      {presentation === "page" ? (
        <section className="wiki-profile-hero" aria-labelledby="wiki-profile-title">
          <div>
            <p className="wiki-eyebrow">Lumiere Explorer · Cài đặt</p>
            <h1 id="wiki-profile-title">Cài đặt</h1>
            <p>Quản lý thông tin người dùng và các công cụ không gian làm việc từ một cửa sổ.</p>
          </div>
          <Link className="wiki-secondary-button wiki-profile-back-link" href="/explorer">
            <ArrowLeft size={18} weight="duotone" aria-hidden="true" />
            Về Tệp
          </Link>
        </section>
      ) : null}

      <div className="wiki-profile-workspace">
        <ProfileSidebar
          session={session}
          isAdmin={isAdmin}
          presentation={presentation}
          currentAvatarUrl={form.currentAvatarUrl}
          selectedSection={selectedSection}
          selectProfile={selectProfile}
          selectAdminCommand={selectAdminCommand}
          onLogout={onLogout}
        />

        <section id="wiki-profile-content" className="wiki-profile-content" aria-label="Nội dung Cài đặt">
          {selectedSection === "profile" ? <ProfileEditor session={session} presentation={presentation} form={form} /> : null}

          {isAdmin && selectedSection !== "profile" ? (
            <ProfileAdminContent
              data={data}
              session={session}
              presentation={presentation}
              activeProfileCommand={activeProfileCommand}
              activeProfileAction={activeProfileAction}
              handleProfileCommandChange={handleProfileCommandChange}
              onSessionEnded={onSessionEnded}
            />
          ) : null}
        </section>
      </div>

      <footer className="wiki-profile-footer">
        <span>Lumiere Explorer · Không gian tri thức</span>
      </footer>
    </main>
  );
}
