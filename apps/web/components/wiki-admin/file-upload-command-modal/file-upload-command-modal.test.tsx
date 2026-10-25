import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiRequestError } from "@/lib/wiki-api";
import { ARCHIFY_ZIP_ONLY_MESSAGE } from "@/lib/wiki-errors";
import { WIKI_UPLOAD_CONFLICT_CODE } from "@/lib/wiki-upload-conflicts";
import type { FlowUploadInspection } from "@/lib/wiki-types";
import { document, flow } from "@/test/fixtures";
import { renderWithQuery } from "@/test/render";
import { FileUploadCommandModal } from "./file-upload-command-modal";
import type { FileUploadCommandModalProps } from "./types";

// The resumable transport uses XHR; the dialog only needs the upload id it resolves to.
vi.mock("@/lib/wiki-upload", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/wiki-upload")>(),
  uploadResumable: vi.fn(async () => ({ uploadId: "up-1" })),
  releaseUpload: vi.fn(async () => {}),
  forgetUpload: vi.fn(),
}));

const { uploadResumable } = await import("@/lib/wiki-upload");

const INSPECTION: FlowUploadInspection = {
  originalFileName: "onboarding.archify",
  sizeBytes: 2048,
  fileCount: 3,
  uncompressedBytes: 8192,
  extractedBytes: 8192,
  entrypointFile: "index.html",
  archifyTitle: "Onboarding",
  schemaVersion: 1,
  previewHtml: "<p>preview</p>",
};

function renderModal(overrides: Partial<FileUploadCommandModalProps> = {}) {
  const props: FileUploadCommandModalProps = {
    destinationCategoryId: "c-runbooks",
    destinationLabel: "Runbooks",
    initialFile: null,
    initialManifest: null,
    workspaceBusy: false,
    onClose: vi.fn(),
    onInspect: vi.fn(async () => INSPECTION),
    onSubmit: vi.fn(async () => ({ kind: "document" as const, item: document({ id: "d-new", title: "notes" }) })),
    onFolderCompleted: vi.fn(),
    onUnauthorized: vi.fn(),
    ...overrides,
  };
  return { props, ...renderWithQuery(<FileUploadCommandModal {...props} />) };
}

async function chooseFile(file: File, options: { applyAccept?: boolean } = {}) {
  const user = userEvent.setup({ applyAccept: options.applyAccept ?? true });
  const dialog = screen.getByRole("dialog", { name: "Tải tệp lên" });
  const input = dialog.querySelector<HTMLInputElement>('input[type="file"]:not([webkitdirectory])');
  if (!input) {
    throw new Error("file input not found");
  }
  await user.upload(input, file);
  return user;
}

const markdown = () => new File(["# Họp tuần"], "notes.md", { type: "text/markdown" });
const archify = () => new File(["PK"], "onboarding.archify", { type: "application/zip" });

describe("Upload dialog", () => {
  beforeEach(() => vi.mocked(uploadResumable).mockClear());

  it("uploads a Markdown file into the open folder and closes", async () => {
    const { props } = renderModal();

    const user = await chooseFile(markdown());
    expect(screen.getByText("notes.md")).toBeInTheDocument();
    expect(screen.getByText("Sẵn sàng")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tải tệp lên" }));

    await waitFor(() => expect(props.onClose).toHaveBeenCalledOnce());
    expect(uploadResumable).toHaveBeenCalledWith(expect.any(File), expect.objectContaining({ kind: "document" }));
    expect(props.onSubmit).toHaveBeenCalledWith({ title: "notes", categoryId: "c-runbooks", file: expect.any(File), uploadId: "up-1" });
  });

  it("refuses a file type the wiki does not store", async () => {
    const { props } = renderModal();

    await chooseFile(new File(["MZ"], "setup.exe", { type: "application/octet-stream" }), { applyAccept: false });
    expect(screen.getByRole("alert")).toHaveTextContent("Chỉ nhận tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.");
    expect(screen.getByRole("button", { name: "Tải tệp lên" })).toBeDisabled();
    expect(uploadResumable).not.toHaveBeenCalled();
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it("asks before overwriting a file with the same name, then reuses the same upload", async () => {
    const conflict = new ApiRequestError("Tệp đã tồn tại.", 409, WIKI_UPLOAD_CONFLICT_CODE, {
      code: WIKI_UPLOAD_CONFLICT_CODE,
      conflicts: [{ kind: "document", id: "d-old", title: "notes", fileName: "notes.md", categoryId: "c-runbooks", folderLabel: "Runbooks" }],
    } as never);
    const onSubmit = vi.fn()
      .mockRejectedValueOnce(conflict)
      .mockResolvedValueOnce({ kind: "document", item: document({ id: "d-old", title: "notes" }) });
    const { props } = renderModal({ onSubmit });

    const user = await chooseFile(markdown());
    await user.click(screen.getByRole("button", { name: "Tải tệp lên" }));
    const confirm = await screen.findByRole("dialog", { name: "Ghi đè tệp trùng tên?" });
    // Version history is not kept, so the warning must not promise the old content survives.
    expect(confirm).toHaveTextContent("nội dung hiện tại sẽ bị thay thế vĩnh viễn và không thể khôi phục");
    expect(confirm).not.toHaveTextContent("lịch sử");
    expect(props.onClose).not.toHaveBeenCalled();

    await user.click(within(confirm).getByRole("button", { name: "Ghi đè tệp" }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ uploadId: "up-1" }), true);
    expect(uploadResumable).toHaveBeenCalledOnce();
  });

  it("checks an Archify package as soon as it is chosen and saves it with the same upload", async () => {
    const onSubmit = vi.fn(async () => ({ kind: "flow" as const, item: flow({ id: "f-new", title: "onboarding" }) }));
    const { props } = renderModal({ onSubmit });

    const user = await chooseFile(archify());
    await waitFor(() => expect(props.onInspect).toHaveBeenCalledWith("up-1"));
    await user.click(screen.getByRole("button", { name: "Tải tệp lên" }));

    await waitFor(() => expect(props.onClose).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ title: "onboarding", uploadId: "up-1" }));
    expect(uploadResumable).toHaveBeenCalledOnce();
  });

  it("blocks an Archify package the server does not accept", async () => {
    const { props } = renderModal({ onInspect: vi.fn(async () => null) });

    await chooseFile(archify());
    expect(await screen.findByText(ARCHIFY_ZIP_ONLY_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tải tệp lên" })).toBeDisabled();
    expect(props.onSubmit).not.toHaveBeenCalled();
  });
});
