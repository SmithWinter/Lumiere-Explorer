import { vi } from "vitest";

type Reply = { status?: number; body?: unknown } | ((request: RecordedRequest) => { status?: number; body?: unknown });

export type RecordedRequest = {
  method: string;
  /** Path after the API base, with the query string, e.g. `/wiki/search?q=a`. */
  path: string;
  body: unknown;
};

/**
 * Replaces `fetch` with a route table keyed by "METHOD /path" (query string ignored when matching).
 * Unknown routes answer 404 so a missing stub fails loudly. Returns the requests seen, in order.
 */
export function mockApi(routes: Record<string, Reply>) {
  const requests: RecordedRequest[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const path = url.pathname.replace(/^\/api/, "") + url.search;
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as unknown : init?.body ?? null;
    const request = { method, path, body };
    requests.push(request);
    const reply = routes[`${method} ${url.pathname.replace(/^\/api/, "")}`];
    const { status = 200, body: replyBody = {} } = reply === undefined
      ? { status: 404, body: { message: `No stub for ${method} ${path}` } }
      : typeof reply === "function" ? reply(request) : reply;
    return new Response(JSON.stringify(replyBody), { status, headers: { "Content-Type": "application/json" } });
  }));
  return requests;
}
