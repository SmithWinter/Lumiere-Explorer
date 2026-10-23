import type { ProfileSection, ProfileAdminCommand } from "../types";
import type { ProfileAdminAction } from "../lib/profile-admin-actions";

type SidebarActionProps = {
  action: ProfileAdminAction;
  selectedSection: ProfileSection;
  onSelect: (command: ProfileAdminCommand) => void;
};

export function SidebarAction({ action, selectedSection, onSelect }: SidebarActionProps) {
  const isActive = selectedSection === action.command.type;
  return (
    <button
      className={`wiki-profile-sidebar-link${isActive ? " is-active" : ""}`}
      type="button"
      aria-label={action.label}
      aria-current={isActive ? "page" : undefined}
      onClick={() => onSelect(action.command)}
    >
      <span className="wiki-profile-sidebar-link-icon">{action.icon}</span>
      <span className="wiki-profile-sidebar-link-copy"><strong>{action.label}</strong><small>{action.description}</small></span>
    </button>
  );
}
