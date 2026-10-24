// Relative imports with the .ts extension keep this file runnable by `node --test` (see test:unit).
import { categoryIsWithinSelection, categoryLabel } from "./wiki-formatters.ts";
import type { WikiApiData, WikiCategory, WikiClipboardState } from "./wiki-types.ts";

export type PastePreviewEntry = {
  kind: "category" | "flow";
  id: string;
  label: string;
  locationLabel: string;
  depth: number;
};

export const CUT_PASTE_CYCLE_MESSAGE = "Không thể dán thư mục vào chính nó hoặc thư mục con.";
export const CUT_PASTE_SAME_FOLDER_MESSAGE = "Không thể dán mục vào cùng thư mục hiện tại.";

export function getPasteBlockedReason(
  data: WikiApiData,
  clipboard: WikiClipboardState,
  destinationCategoryId: string | null,
) {
  if (clipboard.mode !== "cut") {
    return null;
  }

  const selectedCategoryIds = clipboard.items
    .filter((item) => item.kind === "category")
    .map((item) => item.id);
  if (destinationCategoryId && selectedCategoryIds.some((categoryId) =>
    categoryIsWithinSelection(data.categories, destinationCategoryId, categoryId),
  )) {
    return CUT_PASTE_CYCLE_MESSAGE;
  }

  const isSameFolderCategory = data.categories.some((category) =>
    selectedCategoryIds.includes(category.id) && category.parentId === destinationCategoryId,
  );
  const selectedFlowIds = new Set(
    clipboard.items.filter((item) => item.kind === "flow").map((item) => item.id),
  );
  const isSameFolderFlow = data.flows.some((flow) =>
    selectedFlowIds.has(flow.id) && flow.categoryId === destinationCategoryId,
  );
  return isSameFolderCategory || isSameFolderFlow ? CUT_PASTE_SAME_FOLDER_MESSAGE : null;
}

export function getPastePreviewEntries(data: WikiApiData, clipboard: WikiClipboardState): PastePreviewEntry[] {
  const categoryById = new Map(data.categories.map((category) => [category.id, category]));
  const selectedCategoryIds = new Set(
    clipboard.items.filter((item) => item.kind === "category").map((item) => item.id),
  );
  const selectedFlowIds = new Set(
    clipboard.items.filter((item) => item.kind === "flow").map((item) => item.id),
  );

  const isInsideSelectedCategory = (categoryId: string): boolean => {
    const visited = new Set<string>();
    let current = categoryById.get(categoryId);
    while (current && !visited.has(current.id)) {
      if (selectedCategoryIds.has(current.id)) {
        return true;
      }
      visited.add(current.id);
      current = current.parentId ? categoryById.get(current.parentId) : undefined;
    }
    return false;
  };

  const affectedCategoryIds = new Set(
    data.categories
      .filter((category) => selectedCategoryIds.has(category.id) || isInsideSelectedCategory(category.id))
      .map((category) => category.id),
  );
  const affectedFlowIds = new Set(
    data.flows
      .filter((flow) => selectedFlowIds.has(flow.id) || (flow.categoryId && affectedCategoryIds.has(flow.categoryId)))
      .map((flow) => flow.id),
  );
  const childrenByParent = new Map<string | null, WikiCategory[]>();
  const flowsByCategory = new Map<string | null, typeof data.flows>();

  for (const category of data.categories) {
    const children = childrenByParent.get(category.parentId) ?? [];
    children.push(category);
    childrenByParent.set(category.parentId, children);
  }
  for (const flow of data.flows) {
    const flows = flowsByCategory.get(flow.categoryId) ?? [];
    flows.push(flow);
    flowsByCategory.set(flow.categoryId, flows);
  }

  const entries: PastePreviewEntry[] = [];
  const listedFlowIds = new Set<string>();
  const visitCategory = (category: WikiCategory, depth: number) => {
    if (!affectedCategoryIds.has(category.id)) {
      return;
    }

    entries.push({
      kind: "category",
      id: category.id,
      label: category.label,
      locationLabel: categoryLabel(data.categories, category.id),
      depth,
    });

    for (const flow of flowsByCategory.get(category.id) ?? []) {
      if (!affectedFlowIds.has(flow.id)) {
        continue;
      }
      listedFlowIds.add(flow.id);
      entries.push({
        kind: "flow",
        id: flow.id,
        label: flow.title,
        locationLabel: categoryLabel(data.categories, flow.categoryId),
        depth: depth + 1,
      });
    }

    for (const child of childrenByParent.get(category.id) ?? []) {
      visitCategory(child, depth + 1);
    }
  };

  for (const category of data.categories) {
    if (affectedCategoryIds.has(category.id) && (!category.parentId || !affectedCategoryIds.has(category.parentId))) {
      visitCategory(category, 0);
    }
  }

  for (const flow of data.flows) {
    if (affectedFlowIds.has(flow.id) && !listedFlowIds.has(flow.id)) {
      entries.push({
        kind: "flow",
        id: flow.id,
        label: flow.title,
        locationLabel: categoryLabel(data.categories, flow.categoryId),
        depth: 0,
      });
    }
  }

  return entries;
}
