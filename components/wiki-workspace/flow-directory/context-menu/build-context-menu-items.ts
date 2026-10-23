import type { WikiAdminContextMenuItem } from "@/components/wiki-workspace/admin-context-menu";
import { buildCategoryMenuItems } from "./build-category-menu-items";
import { buildDocumentMenuItems } from "./build-document-menu-items";
import { buildFlowMenuItems } from "./build-flow-menu-items";
import { buildRootMenuItems } from "./build-root-menu-items";
import { createPasteMenuItem } from "./create-paste-menu-item";
import type { ContextMenuBuilderContext } from "./types";

export function buildContextMenuItems(context: ContextMenuBuilderContext): WikiAdminContextMenuItem[] {
  const pasteMenuItem = createPasteMenuItem(context);
  const { target } = context;
  if (target.kind === "root") {
    return buildRootMenuItems(context, pasteMenuItem);
  }
  if (target.kind === "category") {
    return buildCategoryMenuItems(context, target.value, pasteMenuItem);
  }
  if (target.kind === "document") {
    return buildDocumentMenuItems(context, target.value);
  }
  return buildFlowMenuItems(context, target.value, pasteMenuItem);
}
