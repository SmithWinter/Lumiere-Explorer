import { vi } from "vitest";

import type { WikiFlowDirectoryProps } from "@/components/wiki-workspace/flow-directory/types";
import { category, document, flow } from "./fixtures";

export const WORKSPACE = {
  categories: [category({ id: "c-runbooks", label: "Runbooks" })],
  flows: [flow({ id: "f-deploy", title: "Deploy", categoryId: "c-runbooks" }), flow({ id: "f-login", title: "Login flow" })],
  documents: [document({ id: "d-guide", title: "Hướng dẫn" })],
};

/** Props for WikiFlowDirectory over WORKSPACE with every callback stubbed; override what a test drives. */
export function directoryProps(overrides: Partial<WikiFlowDirectoryProps> = {}): WikiFlowDirectoryProps {
  return {
    categories: WORKSPACE.categories,
    uploadedFlows: WORKSPACE.flows,
    documents: WORKSPACE.documents,
    query: "",
    directorySummary: "",
    onQueryChange: vi.fn(),
    searchResults: [],
    searchLoading: false,
    searchError: null,
    searchHasMore: false,
    onSearchPageNext: vi.fn(),
    isAdmin: true,
    onSelectCategory: vi.fn(),
    onAdminCommand: vi.fn(),
    onFilesDrop: vi.fn(),
    onFolderDrop: vi.fn(),
    onDeleteCategory: vi.fn(),
    onDeleteFlow: vi.fn(),
    onDeleteDocument: vi.fn(),
    onCopySelection: vi.fn(),
    onCutSelection: vi.fn(),
    onPaste: vi.fn(),
    pasteBlockedReasonForDestination: () => null,
    onDeleteSelection: vi.fn(),
    onOpenReader: vi.fn(),
    ...overrides,
  };
}
