import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { WikiAdminContextMenu, type WikiAdminContextMenuItem } from "./admin-context-menu";

function items(): WikiAdminContextMenuItem[] {
  return [
    { id: "open", label: "Mở tệp", icon: null, onSelect: vi.fn() },
    { id: "paste", label: "Dán vào thư mục này", icon: null, disabled: true, tooltip: "Không thể dán vào chính nó.", onSelect: vi.fn() },
    { id: "delete", label: "Xoá tệp", icon: null, onSelect: vi.fn() },
  ];
}

function renderMenu(menuItems = items()) {
  const onClose = vi.fn();
  render(<WikiAdminContextMenu x={40} y={60} items={menuItems} onClose={onClose} />);
  return { onClose, menuItems };
}

const nextFrame = () => new Promise((resolve) => window.requestAnimationFrame(resolve));

describe("Context menu", () => {
  it("focuses the first enabled item and moves with the arrow keys, skipping disabled ones", async () => {
    renderMenu();
    const user = userEvent.setup();

    expect(screen.getByRole("menuitem", { name: "Mở tệp" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Xoá tệp" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Mở tệp" })).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitem", { name: "Xoá tệp" })).toHaveFocus();
  });

  it("explains a disabled item and does not run it", async () => {
    const { menuItems, onClose } = renderMenu();
    const paste = screen.getByRole("menuitem", { name: "Dán vào thư mục này" });

    expect(paste).toBeDisabled();
    expect(paste).toHaveAccessibleDescription("Không thể dán vào chính nó.");
    await userEvent.click(paste);
    expect(menuItems[1].onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("runs the chosen item and closes", async () => {
    const { menuItems, onClose } = renderMenu();

    await userEvent.click(screen.getByRole("menuitem", { name: "Xoá tệp" }));
    expect(menuItems[2].onSelect).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes on Escape and on a click outside, but not on a click inside", async () => {
    const { onClose } = renderMenu();
    const user = userEvent.setup();

    fireEvent.pointerDown(screen.getByRole("menu"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("ignores a scroll that was already on its way when it opened, and closes on a later one", async () => {
    const { onClose } = renderMenu();

    // Bringing the row into view right before the right-click delivers its scroll event a frame later.
    fireEvent.scroll(document.body);
    expect(onClose).not.toHaveBeenCalled();

    await nextFrame();
    fireEvent.scroll(document.body);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
