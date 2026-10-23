import { useMemo } from "react";

import type { UploadedFlow, WikiCategory, WikiDocument } from "@/lib/wiki-types";

/** Folder children, files grouped by folder, and the recursive file counts shown on each folder. */
export function useDirectoryIndex(categories: WikiCategory[], uploadedFlows: UploadedFlow[], documents: WikiDocument[]) {
  const childrenMap = useMemo(() => {
    const map = new Map<string | null, WikiCategory[]>();
    for (const category of categories) {
      const children = map.get(category.parentId) ?? [];
      children.push(category);
      map.set(category.parentId, children);
    }
    return map;
  }, [categories]);

  const flowsByCategory = useMemo(() => {
    const map = new Map<string | null, UploadedFlow[]>();
    for (const flow of uploadedFlows) {
      const flows = map.get(flow.categoryId) ?? [];
      flows.push(flow);
      map.set(flow.categoryId, flows);
    }
    return map;
  }, [uploadedFlows]);

  const documentsByCategory = useMemo(() => {
    const map = new Map<string | null, WikiDocument[]>();
    for (const document of documents) {
      const categoryDocuments = map.get(document.categoryId) ?? [];
      categoryDocuments.push(document);
      map.set(document.categoryId, categoryDocuments);
    }
    return map;
  }, [documents]);

  const categoryFlowCounts = useMemo(() => {
    const counts = new Map<string, number>();

    const countFlows = (categoryId: string, visiting: Set<string> = new Set()): number => {
      const cached = counts.get(categoryId);
      if (cached !== undefined) {
        return cached;
      }
      if (visiting.has(categoryId)) {
        return 0;
      }

      const nextVisiting = new Set(visiting);
      nextVisiting.add(categoryId);
      const directCount = flowsByCategory.get(categoryId)?.length ?? 0;
      const childCount = (childrenMap.get(categoryId) ?? []).reduce(
        (total, child) => total + countFlows(child.id, nextVisiting),
        0,
      );
      const total = directCount + childCount;
      counts.set(categoryId, total);
      return total;
    };

    for (const category of categories) {
      countFlows(category.id);
    }
    return counts;
  }, [categories, childrenMap, flowsByCategory]);

  const categoryDocumentCounts = useMemo(() => {
    const counts = new Map<string, number>();

    const countDocuments = (categoryId: string, visiting: Set<string> = new Set()): number => {
      const cached = counts.get(categoryId);
      if (cached !== undefined) {
        return cached;
      }
      if (visiting.has(categoryId)) {
        return 0;
      }

      const nextVisiting = new Set(visiting);
      nextVisiting.add(categoryId);
      const directCount = documentsByCategory.get(categoryId)?.length ?? 0;
      const childCount = (childrenMap.get(categoryId) ?? []).reduce(
        (total, child) => total + countDocuments(child.id, nextVisiting),
        0,
      );
      const total = directCount + childCount;
      counts.set(categoryId, total);
      return total;
    };

    for (const category of categories) {
      countDocuments(category.id);
    }
    return counts;
  }, [categories, childrenMap, documentsByCategory]);

  return { childrenMap, flowsByCategory, documentsByCategory, categoryFlowCounts, categoryDocumentCounts };
}
