import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { WikiFlowDirectory } from "@/components/wiki-workspace/flow-directory";
import type { WikiSearchApiItem } from "@/lib/wiki-search";
import { directoryProps, WORKSPACE } from "@/test/directory";
import { mockApi, type RecordedRequest } from "@/test/mock-api";
import { renderWithQuery } from "@/test/render";
import { useWorkspaceSearch } from "./use-workspace-search";

/** The search wiring of the workspace page: the hook feeds the directory, as wiki-workspace.tsx does. */
function SearchHarness() {
  const [query, setQuery] = useState("");
  const data = { user: null as never, ...WORKSPACE };
  const { searchResults, searchQuery, searchTotal, searchHasMore, nextSearchPage } = useWorkspaceSearch({ query, data, enabled: true });
  return (
    <WikiFlowDirectory
      {...directoryProps({
        query,
        onQueryChange: setQuery,
        directorySummary: `${searchTotal ?? 0} kết quả`,
        searchResults,
        searchLoading: searchQuery.isFetching,
        searchError: searchQuery.error ? "Lỗi tìm kiếm" : null,
        searchHasMore,
        onSearchPageNext: nextSearchPage,
      })}
    />
  );
}

function item(kind: WikiSearchApiItem["kind"], id: string, title: string, categoryId: string | null = null): WikiSearchApiItem {
  return { kind, id, title, categoryId, snippet: "", indexStatus: "ready", updatedAt: "2026-10-20T08:00:00.000Z" };
}

const PAGES: Record<string, WikiSearchApiItem[]> = {
  "1": [item("flow", "f-deploy", "Deploy", "c-runbooks"), item("flow", "f-login", "Login flow")],
  // The second page repeats a result that moved while the index updated; it must not show twice.
  "2": [item("flow", "f-login", "Login flow"), item("document", "d-guide", "Hướng dẫn")],
};

function searchRequests(requests: RecordedRequest[]) {
  return requests.filter((request) => request.path.startsWith("/wiki/search")).map((request) => new URL(request.path, "http://x").searchParams);
}

describe("Workspace search", () => {
  it("waits for the user to stop typing, then shows results with their folder", async () => {
    const requests = mockApi({
      "GET /wiki/search": ({ path }) => ({
        body: { items: PAGES[new URL(path, "http://x").searchParams.get("page") ?? "1"], page: 1, limit: 20, total: 3, index: { fts: true } },
      }),
    });
    renderWithQuery(<SearchHarness />);

    await userEvent.type(screen.getByPlaceholderText("Tìm tệp, thư mục, nội dung..."), "flow");
    const list = await screen.findByRole("list", { name: "Lumiere Explorer" });
    const deploy = await within(list).findByText("Deploy");
    expect(deploy.closest(".wiki-directory-flow-row")?.querySelector(".wiki-directory-result-location")).toHaveTextContent("Runbooks");

    const sent = searchRequests(requests);
    expect(sent).toHaveLength(1);
    expect(sent[0].get("q")).toBe("flow");
    expect(sent[0].get("page")).toBe("1");
    expect(screen.getByText("3 kết quả")).toBeInTheDocument();
  });

  it("loads the next page on demand and keeps each result once", async () => {
    const requests = mockApi({
      "GET /wiki/search": ({ path }) => {
        const page = Number(new URL(path, "http://x").searchParams.get("page"));
        return { body: { items: PAGES[String(page)], page, limit: 20, total: 3, index: { fts: true } } };
      },
    });
    renderWithQuery(<SearchHarness />);
    const user = userEvent.setup();

    await user.type(screen.getByPlaceholderText("Tìm tệp, thư mục, nội dung..."), "o");
    await user.click(await screen.findByRole("button", { name: "Tải thêm kết quả" }));

    expect(await screen.findByText("Hướng dẫn")).toBeInTheDocument();
    expect(screen.getAllByText("Login flow")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Tải thêm kết quả" })).not.toBeInTheDocument();
    expect(searchRequests(requests).map((params) => params.get("page"))).toEqual(["1", "2"]);
  });

  it("sends nothing for a blank query", async () => {
    const requests = mockApi({});
    renderWithQuery(<SearchHarness />);

    await userEvent.type(screen.getByPlaceholderText("Tìm tệp, thư mục, nội dung..."), "   ");
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(searchRequests(requests)).toHaveLength(0);
    // A blank query keeps the folder view: the root lists its files and folders, not search results.
    await waitFor(() => expect(screen.getByText("Login flow")).toBeInTheDocument());
    expect(screen.queryByText("Deploy")).not.toBeInTheDocument();
  });
});
