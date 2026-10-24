import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";

afterEach(() => {
  cleanup();
  useWikiWorkspaceStore.getState().reset();
});

// jsdom has no matchMedia; the modals ask it whether to skip their closing animation.
if (!window.matchMedia) {
  window.matchMedia = (query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}
