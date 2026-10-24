import type { UploadedFlow, WikiApiData, WikiCategory, WikiDocument } from "@/lib/wiki-types";

export type WikiCategoryDeleteImpact = {
  categories: WikiCategory[];
  descendantCategories: WikiCategory[];
  flows: UploadedFlow[];
  documents: WikiDocument[];
};

/**
 * Mirrors WikiService.deleteCategory(): the whole selected Folder subtree is
 * moved to Trash while every parent/category relationship remains unchanged.
 * The helper deliberately reads the workspace snapshot so confirmation stays
 * aligned with the backend impact contract.
 */
export function getCategoryDeleteImpact(
  data: Pick<WikiApiData, "categories" | "flows" | "documents">,
  categoryIds: string[],
): WikiCategoryDeleteImpact {
  const selectedCategoryIds = new Set(categoryIds);
  const categories = data.categories.filter((category) => selectedCategoryIds.has(category.id));
  const isDescendantOfSelected = (category: WikiCategory) => {
    const visited = new Set<string>();
    let current = category;
    while (current.parentId && !visited.has(current.id)) {
      if (selectedCategoryIds.has(current.parentId)) {
        return true;
      }
      visited.add(current.id);
      const parent = data.categories.find((candidate) => candidate.id === current.parentId);
      if (!parent) {
        break;
      }
      current = parent;
    }
    return false;
  };
  const descendantCategories = data.categories.filter(
    (category) => !selectedCategoryIds.has(category.id) && isDescendantOfSelected(category),
  );
  const affectedCategoryIds = new Set([
    ...selectedCategoryIds,
    ...descendantCategories.map((category) => category.id),
  ]);
  const flows = data.flows.filter(
    (flow) => Boolean(flow.categoryId) && affectedCategoryIds.has(flow.categoryId as string),
  );
  const documents = data.documents.filter(
    (document) => Boolean(document.categoryId) && affectedCategoryIds.has(document.categoryId as string),
  );

  return { categories, descendantCategories, flows, documents };
}
