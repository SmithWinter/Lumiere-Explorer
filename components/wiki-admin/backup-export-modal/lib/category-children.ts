import type { WikiCategory } from "@/lib/wiki-types";

export function categoryChildren(categories: WikiCategory[]) {
  const byParent = new Map<string | null, WikiCategory[]>();
  for (const category of categories) {
    const parentId = category.parentId && categories.some((item) => item.id === category.parentId)
      ? category.parentId
      : null;
    const siblings = byParent.get(parentId) ?? [];
    siblings.push(category);
    byParent.set(parentId, siblings);
  }
  return byParent;
}
