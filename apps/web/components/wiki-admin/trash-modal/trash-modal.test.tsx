import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_TRASH, trashData } from "@/test/fixtures";
import { mockApi } from "@/test/mock-api";
import { renderWithQuery } from "@/test/render";
import { TrashModal } from "./trash-modal";

vi.mock("@/lib/wiki-notifications", () => ({ showWikiToast: vi.fn(), dismissWikiToasts: vi.fn() }));

const { showWikiToast } = await import("@/lib/wiki-notifications");

function renderTrash() {
  const props = { onClose: vi.fn(), onChanged: vi.fn(), onUnauthorized: vi.fn() };
  return { props, ...renderWithQuery(<TrashModal {...props} />) };
}

async function openCardMenu(label: string) {
  const user = userEvent.setup();
  await user.pointer({ keys: "[MouseRight]", target: await screen.findByLabelText(label) });
  return user;
}

describe("Trash", () => {
  beforeEach(() => vi.mocked(showWikiToast).mockClear());

  it("lists the top level of the Trash and opens a trashed folder", async () => {
    mockApi({ "GET /wiki/trash": { body: trashData() } });
    renderTrash();

    expect(await screen.findByLabelText("Thư mục: Quy trình cũ")).toBeInTheDocument();
    expect(screen.getByLabelText("Tệp: Ghi chú họp")).toBeInTheDocument();
    expect(screen.queryByLabelText("Tệp: Onboarding")).not.toBeInTheDocument();

    await userEvent.dblClick(screen.getByLabelText("Thư mục: Quy trình cũ"));
    expect(await screen.findByLabelText("Tệp: Onboarding")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Đường dẫn Thùng rác" })).toHaveTextContent("Quy trình cũ");
  });

  it("says when the Trash is empty", async () => {
    mockApi({ "GET /wiki/trash": { body: EMPTY_TRASH } });
    renderTrash();

    expect(await screen.findByText("Thùng rác đang trống")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Làm trống Thùng rác/ })).toBeDisabled();
  });

  it("filters by the search box and starts each search with nothing selected", async () => {
    mockApi({ "GET /wiki/trash": { body: trashData() } });
    renderTrash();
    const user = userEvent.setup();

    await user.click(await screen.findByLabelText("Chọn tệp Ghi chú họp"));
    expect(screen.getByText("1 đã chọn")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Tìm trong Thùng rác..."), "ghi chú");
    expect(screen.getByText("1/2 mục")).toBeInTheDocument();
    expect(screen.queryByLabelText("Thư mục: Quy trình cũ")).not.toBeInTheDocument();
    expect(screen.queryByText("1 đã chọn")).not.toBeInTheDocument();
  });

  it("restores an item from its context menu, reloads and reports the new Trash", async () => {
    const afterRestore = { ...trashData(), documents: [] };
    let restored = false;
    const requests = mockApi({
      "GET /wiki/trash": () => ({ body: restored ? afterRestore : trashData() }),
      "POST /wiki/trash/restore": () => {
        restored = true;
        return { status: 201, body: {} };
      },
    });
    const { props } = renderTrash();

    const user = await openCardMenu("Tệp: Ghi chú họp");
    await user.click(screen.getByRole("menuitem", { name: "Khôi phục" }));

    await waitFor(() => expect(props.onChanged).toHaveBeenCalledWith(afterRestore));
    expect(requests).toContainEqual({ method: "POST", path: "/wiki/trash/restore", body: { kind: "document", id: "d-notes" } });
    expect(showWikiToast).toHaveBeenCalledWith('Đã khôi phục tệp "Ghi chú họp".', "success");
    await waitFor(() => expect(screen.queryByLabelText("Tệp: Ghi chú họp")).not.toBeInTheDocument());
  });

  it("asks before deleting permanently and keeps the item when the user backs out", async () => {
    const requests = mockApi({ "GET /wiki/trash": { body: trashData() }, "DELETE /wiki/trash/items/document/d-notes": { body: {} } });
    renderTrash();

    const user = await openCardMenu("Tệp: Ghi chú họp");
    await user.click(screen.getByRole("menuitem", { name: "Xoá vĩnh viễn" }));
    const dialog = await screen.findByRole("dialog", { name: 'Xoá vĩnh viễn "Ghi chú họp"?' });
    await user.click(within(dialog).getByRole("button", { name: "Giữ lại trong Thùng rác" }));
    expect(requests.some((request) => request.method === "DELETE")).toBe(false);

    await openCardMenu("Tệp: Ghi chú họp");
    await user.click(screen.getByRole("menuitem", { name: "Xoá vĩnh viễn" }));
    await user.click(within(await screen.findByRole("dialog", { name: 'Xoá vĩnh viễn "Ghi chú họp"?' })).getByRole("button", { name: /Xoá vĩnh viễn/ }));
    await waitFor(() => expect(requests).toContainEqual({ method: "DELETE", path: "/wiki/trash/items/document/d-notes", body: null }));
  });

  it("ends the session when the server says it is no longer valid", async () => {
    mockApi({ "GET /wiki/trash": { status: 401, body: { message: "Unauthorized" } } });
    const { props } = renderTrash();

    await waitFor(() => expect(props.onUnauthorized).toHaveBeenCalledWith(
      "Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.",
    ));
    expect(showWikiToast).not.toHaveBeenCalled();
  });
});
