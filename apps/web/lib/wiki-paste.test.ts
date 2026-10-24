import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CUT_PASTE_CYCLE_MESSAGE,
  CUT_PASTE_SAME_FOLDER_MESSAGE,
  getPasteBlockedReason,
  getPastePreviewEntries,
} from "./wiki-paste.ts";
import type { WikiApiData, WikiClipboardState } from "./wiki-types.ts";

function folder(id: string, label: string, parentId: string | null) {
  return { id, label, parentId, slug: id, createdAt: "2026-01-01T00:00:00.000Z" };
}

function archify(id: string, title: string, categoryId: string | null) {
  return { id, title, categoryId };
}

// Only the fields the paste helpers read are filled in.
function workspace(
  categories: ReturnType<typeof folder>[],
  flows: ReturnType<typeof archify>[] = [],
) {
  return { categories, flows, documents: [] } as unknown as WikiApiData;
}

const tree = workspace(
  [
    folder("docs", "Docs", null),
    folder("guides", "Guides", "docs"),
    folder("drafts", "Drafts", "guides"),
    folder("archive", "Archive", null),
  ],
  [archify("flow-1", "Flow one", "guides"), archify("flow-2", "Flow two", null)],
);

function clipboard(mode: "copy" | "cut", ...items: Array<["category" | "flow", string]>): WikiClipboardState {
  return { mode, items: items.map(([kind, id]) => ({ kind, id })) };
}

describe("getPasteBlockedReason", () => {
  it("blocks cutting a folder into itself", () => {
    assert.equal(getPasteBlockedReason(tree, clipboard("cut", ["category", "docs"]), "docs"), CUT_PASTE_CYCLE_MESSAGE);
  });

  it("blocks cutting a folder into one of its descendants", () => {
    assert.equal(getPasteBlockedReason(tree, clipboard("cut", ["category", "docs"]), "drafts"), CUT_PASTE_CYCLE_MESSAGE);
  });

  it("blocks cutting an item into the folder it already lives in", () => {
    assert.equal(getPasteBlockedReason(tree, clipboard("cut", ["category", "guides"]), "docs"), CUT_PASTE_SAME_FOLDER_MESSAGE);
    assert.equal(getPasteBlockedReason(tree, clipboard("cut", ["flow", "flow-2"]), null), CUT_PASTE_SAME_FOLDER_MESSAGE);
  });

  it("allows a cut into a different folder and never blocks a copy", () => {
    assert.equal(getPasteBlockedReason(tree, clipboard("cut", ["category", "guides"]), "archive"), null);
    assert.equal(getPasteBlockedReason(tree, clipboard("cut", ["flow", "flow-1"]), "archive"), null);
    assert.equal(getPasteBlockedReason(tree, clipboard("copy", ["category", "docs"]), "docs"), null);
    assert.equal(getPasteBlockedReason(tree, clipboard("copy", ["flow", "flow-2"]), null), null);
  });
});

describe("getPastePreviewEntries", () => {
  it("lists a selected folder with everything inside it, indented by depth", () => {
    const entries = getPastePreviewEntries(tree, clipboard("copy", ["category", "docs"]));
    assert.deepEqual(
      entries.map((entry) => [entry.kind, entry.id, entry.depth]),
      [
        ["category", "docs", 0],
        ["category", "guides", 1],
        ["flow", "flow-1", 2],
        ["category", "drafts", 2],
      ],
    );
    assert.equal(entries[1].locationLabel, "Docs / Guides");
  });

  it("lists a directly selected file at depth zero with its folder path", () => {
    const entries = getPastePreviewEntries(tree, clipboard("copy", ["flow", "flow-1"]));
    assert.deepEqual(entries, [
      { kind: "flow", id: "flow-1", label: "Flow one", locationLabel: "Docs / Guides", depth: 0 },
    ]);
  });

  it("lists the root-level file once and skips items that no longer exist", () => {
    const entries = getPastePreviewEntries(tree, clipboard("copy", ["flow", "flow-2"], ["flow", "gone"], ["category", "missing"]));
    assert.deepEqual(entries.map((entry) => entry.id), ["flow-2"]);
    assert.equal(entries[0].locationLabel, "Lumiere Explorer");
  });
});
