import { useEffect } from "react";

import type { WikiApiData } from "@/lib/wiki-types";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";

/** Drops selected items that no longer exist after the workspace reloads. */
export function useSelectionPrune(data: WikiApiData | null) {
  const setSelection = useWikiWorkspaceStore((state) => state.setSelection);
  const clearSelection = useWikiWorkspaceStore((state) => state.clearSelection);

  useEffect(() => {
    if (!data) {
      clearSelection();
      return;
    }
    const available = new Set([
      ...data.categories.map((category) => "category:" + category.id),
      ...data.flows.map((flow) => "flow:" + flow.id),
      ...data.documents.map((document) => "document:" + document.id),
    ]);
    const currentSelection = useWikiWorkspaceStore.getState().selection;
    const nextSelection = currentSelection.filter((item) => available.has(item.kind + ":" + item.id));
    if (nextSelection.length !== currentSelection.length) {
      setSelection(nextSelection);
    }
  }, [clearSelection, data, setSelection]);
}
