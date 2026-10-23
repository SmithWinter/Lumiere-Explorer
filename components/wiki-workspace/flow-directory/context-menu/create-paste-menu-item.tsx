import { Clipboard } from "@phosphor-icons/react";
import type { ContextMenuBuilderContext, PasteMenuItemFactory } from "./types";

export function createPasteMenuItem(context: ContextMenuBuilderContext): PasteMenuItemFactory {
  const { hasClipboardItems, pasteBlockedReasonForDestination, onPaste } = context;
  return (id, destinationCategoryId) => {
    if (!hasClipboardItems) {
      return [];
    }

    const blockedReason = pasteBlockedReasonForDestination(destinationCategoryId);
    return [{
      id,
      label: "Dán vào thư mục này",
      icon: <Clipboard size={18} weight="duotone" aria-hidden="true" />,
      disabled: Boolean(blockedReason),
      tooltip: blockedReason ?? undefined,
      onSelect: () => onPaste(destinationCategoryId),
    }];
  };
}
