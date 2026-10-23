import { SignOut } from "@phosphor-icons/react";

import type { DesktopState } from "../hooks/use-desktop-state";

type AppleMenuProps = {
  desktop: DesktopState;
  onLogout: () => void;
};

export function AppleMenu({ desktop, onLogout }: AppleMenuProps) {
  const { appleMenuRef, appleMenuOpen } = desktop;
  if (!appleMenuOpen) {
    return null;
  }

  return (
    <div ref={appleMenuRef} className="mac-desktop-apple-menu" role="menu" aria-label="Menu Apple">
      <button className="mac-desktop-menu-logout" type="button" role="menuitem" onClick={onLogout}>
        <SignOut size={17} weight="duotone" aria-hidden="true" />
        Đăng xuất
      </button>
    </div>
  );
}
