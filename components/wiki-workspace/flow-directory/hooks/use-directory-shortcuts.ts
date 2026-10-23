import { useEffect } from "react";

import type { WikiSelectionItem } from "@/lib/wiki-types";
import { isEditableTarget } from "../lib/is-editable-target";

type UseDirectoryShortcutsOptions = {
  isAdmin: boolean;
  selection: WikiSelectionItem[];
  visibleItems: WikiSelectionItem[];
  hasClipboardItems: boolean;
  setSelection: (items: WikiSelectionItem[]) => void;
  onCopySelection: () => void;
  onCutSelection: () => void;
  onPaste: (destinationCategoryId?: string | null) => void;
  onDeleteSelection: () => void;
};

/** Select all, copy, cut, paste and delete from the keyboard. */
export function useDirectoryShortcuts({
  isAdmin,
  selection,
  visibleItems,
  hasClipboardItems,
  setSelection,
  onCopySelection,
  onCutSelection,
  onPaste,
  onDeleteSelection,
}: UseDirectoryShortcutsOptions) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isAdmin || isEditableTarget(event.target) || event.defaultPrevented) {
        return;
      }

      const hasModifier = event.metaKey || event.ctrlKey;
      if (hasModifier && event.key.toLocaleLowerCase() === "a") {
        event.preventDefault();
        setSelection(visibleItems);
        return;
      }
      if (hasModifier && event.key.toLocaleLowerCase() === "c" && selection.length > 0) {
        event.preventDefault();
        onCopySelection();
        return;
      }
      if (hasModifier && event.key.toLocaleLowerCase() === "x" && selection.length > 0) {
        event.preventDefault();
        onCutSelection();
        return;
      }
      if (hasModifier && event.key.toLocaleLowerCase() === "v" && hasClipboardItems) {
        event.preventDefault();
        onPaste();
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && selection.length > 0) {
        event.preventDefault();
        onDeleteSelection();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    hasClipboardItems,
    isAdmin,
    onCopySelection,
    onCutSelection,
    onDeleteSelection,
    onPaste,
    setSelection,
    selection.length,
    visibleItems,
  ]);
}
