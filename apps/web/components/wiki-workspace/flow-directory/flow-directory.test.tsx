import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";
import { directoryProps } from "@/test/directory";
import { renderWithQuery } from "@/test/render";
import { WikiFlowDirectory } from "./flow-directory";

async function rightClick(element: Element) {
  const user = userEvent.setup();
  await user.pointer({ keys: "[MouseRight]", target: element });
  return user;
}

describe("Directory context menu", () => {
  it("selects the right-clicked file and copies it", async () => {
    const props = directoryProps();
    renderWithQuery(<WikiFlowDirectory {...props} />);

    const user = await rightClick(screen.getByText("Login flow"));
    expect(screen.getByLabelText("Chọn tệp Login flow")).toBeChecked();
    const menu = screen.getByRole("menu", { name: "Thao tác quản trị" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Mở tệp", "Sao chép tệp", "Cắt tệp", "Chỉnh sửa tệp", "Tải gói gốc", "Xoá tệp",
    ]);

    await user.click(within(menu).getByRole("menuitem", { name: "Sao chép tệp" }));
    expect(props.onCopySelection).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("acts on the whole selection when the clicked file is part of it", async () => {
    const props = directoryProps();
    renderWithQuery(<WikiFlowDirectory {...props} />);
    const user = userEvent.setup();

    await user.click(screen.getByLabelText("Chọn tệp Login flow"));
    await user.click(screen.getByLabelText("Chọn tệp Hướng dẫn"));
    await rightClick(screen.getByText("Login flow"));

    await user.click(screen.getByRole("menuitem", { name: "Xoá mục đã chọn" }));
    expect(props.onDeleteSelection).toHaveBeenCalledOnce();
  });

  it("offers paste on the folder background only while something is on the clipboard", async () => {
    const props = directoryProps();
    renderWithQuery(<WikiFlowDirectory {...props} />);
    const list = screen.getByRole("list", { name: "Lumiere Explorer" });

    await rightClick(list);
    expect(screen.queryByRole("menuitem", { name: "Dán vào thư mục này" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    act(() => useWikiWorkspaceStore.getState().copySelection([{ kind: "flow", id: "f-deploy" }]));
    const user = await rightClick(list);
    await user.click(screen.getByRole("menuitem", { name: "Dán vào thư mục này" }));
    expect(props.onPaste).toHaveBeenCalledWith(null);
  });

  it("disables paste where the clipboard cannot go and says why", async () => {
    const props = directoryProps({ pasteBlockedReasonForDestination: () => "Không thể dán thư mục vào chính nó." });
    renderWithQuery(<WikiFlowDirectory {...props} />);
    act(() => useWikiWorkspaceStore.getState().copySelection([{ kind: "category", id: "c-runbooks" }]));

    await rightClick(screen.getByRole("list", { name: "Lumiere Explorer" }));
    const paste = screen.getByRole("menuitem", { name: "Dán vào thư mục này" });
    expect(paste).toBeDisabled();
    expect(paste).toHaveAccessibleDescription("Không thể dán thư mục vào chính nó.");
  });

  it("shows no menu to members", async () => {
    renderWithQuery(<WikiFlowDirectory {...directoryProps({ isAdmin: false })} />);

    await rightClick(screen.getByText("Login flow"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
