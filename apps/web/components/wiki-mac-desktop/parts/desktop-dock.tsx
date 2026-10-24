import type { MacDesktopDockItem } from "../lib/build-dock-items";
import type { DesktopState } from "../hooks/use-desktop-state";

type DesktopDockProps = {
  desktop: DesktopState;
  dockItems: MacDesktopDockItem[];
};

export function DesktopDock({ desktop, dockItems }: DesktopDockProps) {
  const { finderMounted, settingsMounted, readerMounted, totpMounted, activeCommand } = desktop;
  return (
    <nav className="mac-desktop-dock" aria-label="Dock ứng dụng">
      <div className="mac-desktop-dock-items">
        {dockItems.map((shortcut) => {
          const isActive = shortcut.key === "reader"
            ? readerMounted
            : shortcut.key === "totp"
              ? totpMounted
              : shortcut.key === "settings"
              ? settingsMounted
              : finderMounted && (shortcut.key === "trash" ? activeCommand === "trash" : activeCommand === "finder");

          return (
            <div
              className={`mac-desktop-dock-group${shortcut.separated ? " is-separated" : ""}`}
              key={shortcut.key}
            >
              <button
                className={`mac-desktop-dock-item${isActive ? " is-active" : ""}`}
                type="button"
                aria-label={shortcut.label}
                aria-pressed={isActive}
                data-tone={shortcut.tone}
                title={shortcut.label}
                onClick={shortcut.onClick}
              >
                <span className="mac-desktop-dock-icon mac-desktop-dock-icon--image">
                  {shortcut.icon}
                </span>
                <span className="mac-desktop-dock-tooltip" aria-hidden="true">{shortcut.label}</span>
                <span className="mac-desktop-dock-indicator" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </nav>
  );
}
