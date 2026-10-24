import {
  useInfiniteQuery,
  useQuery,
  type QueryClient,
} from "@tanstack/react-query";

import { apiCall, apiRoutePath, apiText, type ApiRoute } from "@/lib/wiki-api";
import type { WikiApiData, WikiDocument, WikiManagedUser } from "@/lib/wiki-types";
import type { WikiSearchItem } from "@lumiere/contracts";

export const wikiQueryKeys = {
  workspace: ["wiki", "workspace"] as const,
  managedUsers: ["wiki", "managed-users"] as const,
  trash: ["wiki", "trash"] as const,
  documentContent: (documentId: string, updatedAt: string) => ["wiki", "document-content", documentId, updatedAt] as const,
  search: (query: string, kind?: string, categoryId?: string) => ["wiki", "search", query, kind ?? "all", categoryId ?? "all"] as const,
};

export function fetchWikiWorkspace(signal?: AbortSignal) {
  return apiCall("get", "/wiki", { init: { signal } });
}

export function fetchManagedUsers(signal?: AbortSignal) {
  return apiCall("get", "/auth/users", { init: { signal } });
}

export function fetchWikiTrash(signal?: AbortSignal) {
  return apiCall("get", "/wiki/trash", { init: { signal } });
}

/** The Trash changes from many places (deletes, restores, other admins), so it is always read fresh. */
export function useWikiTrashQuery() {
  return useQuery({
    queryKey: wikiQueryKeys.trash,
    queryFn: ({ signal }) => fetchWikiTrash(signal),
    staleTime: 0,
  });
}

/** Text of a Markdown document; the key carries `updatedAt`, so an overwritten file is read again. */
export function useDocumentContentQuery(document: WikiDocument | null) {
  const isMarkdown = document?.documentType === "markdown";
  return useQuery({
    queryKey: wikiQueryKeys.documentContent(document?.id ?? "", document?.updatedAt ?? ""),
    queryFn: ({ signal }) => apiText(
      apiRoutePath("/wiki/documents/{id}/content" satisfies ApiRoute<"get">, { id: document?.id ?? "" }),
      { signal },
    ),
    enabled: isMarkdown,
  });
}

export function useWikiWorkspaceQuery(enabled: boolean) {
  return useQuery({
    queryKey: wikiQueryKeys.workspace,
    queryFn: ({ signal }) => fetchWikiWorkspace(signal),
    enabled,
  });
}

export function useManagedUsersQuery(enabled: boolean) {
  return useQuery({
    queryKey: wikiQueryKeys.managedUsers,
    queryFn: ({ signal }) => fetchManagedUsers(signal),
    enabled,
  });
}

const WIKI_SEARCH_PAGE_SIZE = 20;

/** Filename and content search, one page of 20 at a time; `fetchNextPage` loads the next one. */
export function useWikiSearchQuery(
  query: string,
  options: { enabled: boolean; kind?: WikiSearchItem["kind"]; categoryId?: string } = { enabled: false },
) {
  return useInfiniteQuery({
    queryKey: wikiQueryKeys.search(query, options.kind, options.categoryId),
    queryFn: ({ signal, pageParam }) => apiCall("get", "/wiki/search", {
      query: { q: query, page: pageParam, limit: WIKI_SEARCH_PAGE_SIZE, kind: options.kind, categoryId: options.categoryId },
      init: { signal },
    }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, pages) =>
      pages.reduce((count, page) => count + page.items.length, 0) < lastPage.total && lastPage.items.length > 0
        ? lastPage.page + 1
        : undefined,
    enabled: options.enabled && Boolean(query),
    staleTime: 10_000,
  });
}

export function updateWikiWorkspaceQuery(
  queryClient: QueryClient,
  updater: (current: WikiApiData) => WikiApiData,
) {
  queryClient.setQueryData<WikiApiData>(wikiQueryKeys.workspace, (current) => current ? updater(current) : current);
}

export function updateManagedUsersQuery(
  queryClient: QueryClient,
  updater: (current: { users: WikiManagedUser[] }) => { users: WikiManagedUser[] },
) {
  queryClient.setQueryData<{ users: WikiManagedUser[] }>(wikiQueryKeys.managedUsers, (current) => current ? updater(current) : current);
}

export function invalidateWikiWorkspaceCache(
  queryClient: QueryClient,
  refetchType: "active" | "none" = "none",
) {
  return queryClient.invalidateQueries({
    queryKey: wikiQueryKeys.workspace,
    exact: true,
    refetchType,
  });
}

export function invalidateWikiSearchCache(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    queryKey: ["wiki", "search"],
    refetchType: "active",
  });
}

export function clearWikiQueryCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: ["wiki"] });
}
