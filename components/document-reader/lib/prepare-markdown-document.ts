import { markdownHeadingId } from "./markdown-heading-id";
import { parseMarkdownBlocks } from "./parse-markdown-blocks";
import type { MarkdownHeading } from "./markdown-types";

export function prepareMarkdownDocument(content: string) {
  const seen = new Map<string, number>();
  const headings: MarkdownHeading[] = [];
  const blocks = parseMarkdownBlocks(content).map((block, index) => {
    if (block.kind !== "heading") return block;
    const id = markdownHeadingId(block.text, index, seen);
    headings.push({ id, level: block.level, text: block.text });
    return { ...block, id };
  });
  return { blocks, headings };
}
