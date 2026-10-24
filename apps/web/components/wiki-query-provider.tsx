"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

export const LUMIERE_QUERY_CACHE_TTL_MS = 15_000;

const isProduction = process.env.NODE_ENV === "production";

function createWikiQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: isProduction ? LUMIERE_QUERY_CACHE_TTL_MS : 0,
        gcTime: isProduction ? LUMIERE_QUERY_CACHE_TTL_MS : 0,
        retry: false,
        refetchOnReconnect: false,
        refetchOnWindowFocus: false,
      },
    },
  });
}

export function WikiQueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createWikiQueryClient);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
