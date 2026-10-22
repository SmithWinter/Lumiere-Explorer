import type { UploadedFlow, WikiCategory, WikiDocument } from "@/lib/wiki-types";

export const LUMIERE_ROOT_CATEGORY_LABEL = "Lumiere Explorer";

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function formatDateTime(value: string): string {
  const date = new Date(value);
  const time = new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  const calendarDate = new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
  return `${time} · ${calendarDate}`;
}

export function formatLastLogin(value: string): string {
  return value ? formatDate(value) : "Chưa đăng nhập";
}

export function getCategoryPath(categories: WikiCategory[], categoryId: string | null): WikiCategory[] {
  if (!categoryId) {
    return [];
  }

  const path: WikiCategory[] = [];
  const visited = new Set<string>();
  let current = categories.find((category) => category.id === categoryId);

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    path.unshift(current);
    current = current.parentId
      ? categories.find((category) => category.id === current?.parentId)
      : undefined;
  }

  return path;
}

export function categoryLabel(categories: WikiCategory[], categoryId: string | null): string {
  return getCategoryPath(categories, categoryId).map((category) => category.label).join(" / ") || LUMIERE_ROOT_CATEGORY_LABEL;
}

export function categoryIsWithinSelection(
  categories: WikiCategory[],
  categoryId: string | null,
  selectedCategoryId: string | null,
): boolean {
  if (!selectedCategoryId) {
    return true;
  }

  const visited = new Set<string>();
  let current = categories.find((category) => category.id === categoryId);
  while (current && !visited.has(current.id)) {
    if (current.id === selectedCategoryId) {
      return true;
    }
    visited.add(current.id);
    current = current.parentId ? categories.find((category) => category.id === current?.parentId) : undefined;
  }

  return false;
}

export function flowMatches(flow: UploadedFlow, categories: WikiCategory[], query: string): boolean {
  if (!query) {
    return true;
  }

  return flow.originalFileName.toLocaleLowerCase("vi").includes(query);
}

export function documentMatches(document: WikiDocument, categories: WikiCategory[], query: string): boolean {
  if (!query) {
    return true;
  }

  return document.originalFileName.toLocaleLowerCase("vi").includes(query);
}
