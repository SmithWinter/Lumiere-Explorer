import { create } from "zustand";

import type { WikiClipboardItem, WikiClipboardState, WikiSelectionItem } from "@/lib/wiki-types";

export type WikiNavigationHistory = {
  entries: Array<string | null>;
  index: number;
};

type WikiWorkspaceState = {
  query: string;
  selectedCategoryId: string | null;
  navigationHistory: WikiNavigationHistory;
  selection: WikiSelectionItem[];
  clipboard: WikiClipboardState | null;
  setQuery: (query: string) => void;
  navigateToCategory: (categoryId: string | null) => void;
  setNavigationHistory: (history: WikiNavigationHistory) => void;
  setSelection: (selection: WikiSelectionItem[]) => void;
  clearSelection: () => void;
  copySelection: (selection: WikiClipboardItem[]) => void;
  cutSelection: (selection: WikiClipboardItem[]) => void;
  clearClipboard: () => void;
  reset: () => void;
};

const emptyWorkspaceState = () => ({
  query: "",
  selectedCategoryId: null,
  navigationHistory: { entries: [null], index: 0 },
  selection: [],
  clipboard: null,
});

export const useWikiWorkspaceStore = create<WikiWorkspaceState>((set) => ({
  ...emptyWorkspaceState(),
  setQuery: (query) => set({ query }),
  navigateToCategory: (selectedCategoryId) => set({ selectedCategoryId, selection: [] }),
  setNavigationHistory: (navigationHistory) => set({ navigationHistory }),
  setSelection: (selection) => set({ selection: [...selection] }),
  clearSelection: () => set({ selection: [] }),
  copySelection: (selection) => set({ clipboard: selection.length > 0 ? { mode: "copy", items: [...selection] } : null }),
  cutSelection: (selection) => set({ clipboard: selection.length > 0 ? { mode: "cut", items: [...selection] } : null }),
  clearClipboard: () => set({ clipboard: null }),
  reset: () => set(emptyWorkspaceState()),
}));
