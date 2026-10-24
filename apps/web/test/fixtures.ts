import type { UploadedFlow, WikiCategory, WikiDocument, WikiTrashData } from "@/lib/wiki-types";

const AT = "2026-10-20T08:00:00.000Z";

export function category(overrides: Partial<WikiCategory> & Pick<WikiCategory, "id" | "label">): WikiCategory {
  return { parentId: null, slug: overrides.id, createdAt: AT, createdBy: "admin", ...overrides };
}

export function flow(overrides: Partial<UploadedFlow> & Pick<UploadedFlow, "id" | "title">): UploadedFlow {
  return {
    categoryId: null,
    originalFileName: `${overrides.title}.archify`,
    storageKey: `${overrides.id}.archify`,
    sizeBytes: 2048,
    fileNames: ["index.html"],
    extractionStatus: "ready",
    extractedBytes: 4096,
    entrypointFile: "index.html",
    extractedAt: AT,
    uploadedAt: AT,
    uploadedBy: "admin",
    ...overrides,
  };
}

export function document(overrides: Partial<WikiDocument> & Pick<WikiDocument, "id" | "title">): WikiDocument {
  return {
    categoryId: null,
    originalFileName: `${overrides.title}.md`,
    storageKey: `${overrides.id}.md`,
    documentType: "markdown",
    mimeType: "text/markdown",
    sizeBytes: 512,
    createdAt: AT,
    updatedAt: AT,
    createdBy: "admin",
    ...overrides,
  };
}

/** Trash with one folder holding one Archify file, and one loose Markdown file at the root. */
export function trashData(): WikiTrashData {
  return {
    categories: [{ ...category({ id: "c-old", label: "Quy trình cũ" }), locationLabel: "Lumiere Explorer", trashedAt: AT }],
    flows: [{ ...flow({ id: "f-onboarding", title: "Onboarding", categoryId: "c-old" }), locationLabel: "Quy trình cũ", trashedAt: AT }],
    documents: [{ ...document({ id: "d-notes", title: "Ghi chú họp" }), locationLabel: "Lumiere Explorer", trashedAt: AT }],
  };
}

export const EMPTY_TRASH: WikiTrashData = { categories: [], flows: [], documents: [] };
