import type { WikiSelectionItem, UploadedFlow } from "@/lib/wiki-types";
import { apiUrl } from "@/lib/wiki-api";

export function selectionKey(item: WikiSelectionItem) {
  return item.kind + ":" + item.id;
}

export function isEditableTarget(target: EventTarget | null) {
  return target instanceof HTMLElement
    && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

export const downloadFlow = (flow: UploadedFlow) => {
  const link = document.createElement("a");
  link.href = apiUrl(`/wiki/flows/${encodeURIComponent(flow.id)}/download`);
  link.download = flow.originalFileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
};
