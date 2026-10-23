import type { WikiSelectionItem } from "@/lib/wiki-types";

export function selectionKey(item: WikiSelectionItem) {
  return item.kind + ":" + item.id;
}
