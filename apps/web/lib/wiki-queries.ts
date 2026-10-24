import {
  useQuery,
  type QueryClient,
} from "@tanstack/react-query";

import { apiRequest } from "@/lib/wiki-api";
import type { WikiApiData, WikiManagedUser } from "@/lib/wiki-types";
import type { WikiSearchApiResponse } from "@/lib/wiki-search";

export const wikiQueryKeys = {
  workspace: ["wiki", "workspace"] as const,
  managedUsers: ["wiki", "managed-users"] as const,
  search: (query: string, page: number, kind?: string, categoryId?: string) => ["wiki", "search", query, page, kind ?? "all", categoryId ?? "all"] as const,
};

export function fetchWikiWorkspace(signal?: AbortSignal) {
  return apiRequest<WikiApiData>("/wiki", { signal });
}

export function fetchManagedUsers(signal?: AbortSignal) {
  return apiRequest<{ users: WikiManagedUser[] }>("/auth/users", { signal });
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

export function useWikiSearchQuery(
  query: string,
  options: { enabled: boolean; page?: number; kind?: string; categoryId?: string } = { enabled: false },
) {
  const page = options.page ?? 1;
  const params = new URLSearchParams({ q: query, page: String(page), limit: "20" });
  if (options.kind) {
    params.set("kind", options.kind);
  }
  if (options.categoryId) {
    params.set("categoryId", options.categoryId);
  }
  return useQuery({
    queryKey: wikiQueryKeys.search(query, page, options.kind, options.categoryId),
    queryFn: ({ signal }) => apiRequest<WikiSearchApiResponse>(`/wiki/search?${params.toString()}`, { signal }),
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
