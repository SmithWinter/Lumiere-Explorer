import type { WikiApiData, WikiUser } from "@/lib/wiki-types";
import type { WikiToastTone } from "@/lib/wiki-notifications";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";

export type ProfileAdminCommand = Extract<
  WikiAdminCommandRequest,
  { type: "users" | "backup" | "restore" | "audit" }
>;

export type ProfileSection = "profile" | ProfileAdminCommand["type"];

export type WikiProfilePageProps = {
  data: WikiApiData;
  session: WikiUser;
  isAdmin: boolean;
  adminCommand: WikiAdminCommandRequest | null;
  onAdminCommand: (command: ProfileAdminCommand) => void;
  onAdminCommandChange: (command: WikiAdminCommandRequest | null) => void;
  onSessionChange: (session: WikiUser) => void;
  onSessionEnded: (message: string, tone?: WikiToastTone) => void;
  onLogout: () => void;
  presentation?: "page" | "settings";
};
