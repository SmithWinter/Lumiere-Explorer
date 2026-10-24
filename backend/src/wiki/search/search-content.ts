import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import type { DocumentType } from "../../common/types";
import { MAX_MARKDOWN_DOCUMENT_BYTES } from "../uploads/upload-limits";
import { MAX_CANDIDATE_BYTES } from "../zip/zip.shared";
import type { SearchStatus } from "./search-index.shared";

/** Text kept per File so the index stays small even for large Markdown or Archify packages. */
export const MAX_SEARCH_CONTENT_CHARS = 1_000_000;

export type SearchContent = { content: string; indexStatus: SearchStatus };

/** Keys of candidate.json that hold identifiers, layout or links rather than readable text. */
const NON_TEXT_KEY = /^(type|kind|shape|variant|color|colour|icon|theme|style|class|from|to|source|target|href|url|src|output|schema_version|diagram_type|x|y|width|height|order|index)$/i;
const ID_KEY = /^ids?$|_ids?$|Ids?$/;

export async function readMarkdownSearchContent(filePath: string): Promise<SearchContent> {
  try {
    const { size } = await stat(filePath);
    if (size > MAX_MARKDOWN_DOCUMENT_BYTES) {
      return { content: "", indexStatus: "failed" };
    }
    return { content: markdownToSearchText(await readFile(filePath, "utf8")), indexStatus: "ready" };
  } catch {
    return { content: "", indexStatus: "failed" };
  }
}

/** Reads the readable labels of an extracted Archify package from its candidate.json. */
export async function readArchifySearchContent(extractedDirectory: string, fileNames: string[]): Promise<SearchContent> {
  const candidateName = fileNames.find((name) => path.posix.basename(name).toLowerCase() === "candidate.json");
  if (!candidateName) {
    return { content: "", indexStatus: "failed" };
  }
  const root = path.resolve(extractedDirectory);
  const candidatePath = path.resolve(root, ...candidateName.split("/"));
  if (!candidatePath.startsWith(`${root}${path.sep}`)) {
    return { content: "", indexStatus: "failed" };
  }
  try {
    const { size } = await stat(candidatePath);
    if (size > MAX_CANDIDATE_BYTES) {
      return { content: "", indexStatus: "failed" };
    }
    const candidate = JSON.parse(await readFile(candidatePath, "utf8")) as unknown;
    return { content: candidateToSearchText(candidate), indexStatus: "ready" };
  } catch {
    return { content: "", indexStatus: "failed" };
  }
}

/** PDF and image Files are found by name and Folder only. */
export function metadataOnlySearchContent(documentType: DocumentType): SearchContent | null {
  return documentType === "markdown" ? null : { content: "", indexStatus: "metadata_only" };
}

export function markdownToSearchText(source: string) {
  const text = source
    .replace(/```[^\n]*\n?/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>+|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_~`|]+/g, " ");
  return limitSearchText(text);
}

export function candidateToSearchText(candidate: unknown) {
  const parts: string[] = [];
  let length = 0;
  const visit = (value: unknown, key: string | null) => {
    if (length >= MAX_SEARCH_CONTENT_CHARS) {
      return;
    }
    if (typeof value === "string") {
      if (key !== null && (NON_TEXT_KEY.test(key) || ID_KEY.test(key))) {
        return;
      }
      const text = value.trim();
      if (text && /\p{L}/u.test(text) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
        parts.push(text);
        length += text.length + 1;
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        visit(item, key);
      }
      return;
    }
    if (value && typeof value === "object") {
      for (const [childKey, child] of Object.entries(value)) {
        visit(child, childKey);
      }
    }
  };
  visit(candidate, null);
  return limitSearchText(parts.join("\n"));
}

function limitSearchText(text: string) {
  const collapsed = text.replace(/[ \t\f\v]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  return collapsed.length > MAX_SEARCH_CONTENT_CHARS ? collapsed.slice(0, MAX_SEARCH_CONTENT_CHARS) : collapsed;
}
