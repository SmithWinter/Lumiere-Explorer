/** Private-use characters the search API puts around matched words in a snippet. */
export const SNIPPET_MATCH_START = "";
export const SNIPPET_MATCH_END = "";

export type SearchSnippetPart = { text: string; match: boolean };

/** Splits an API snippet into plain and matched parts without ever treating it as HTML. */
export function splitSearchSnippet(snippet: string): SearchSnippetPart[] {
  const parts: SearchSnippetPart[] = [];
  let match = false;
  let text = "";
  for (const character of snippet) {
    if (character === SNIPPET_MATCH_START || character === SNIPPET_MATCH_END) {
      if (text) {
        parts.push({ text, match });
      }
      text = "";
      match = character === SNIPPET_MATCH_START;
      continue;
    }
    text += character;
  }
  if (text) {
    parts.push({ text, match });
  }
  return parts;
}

/** A snippet is worth showing only when it adds something beyond the name already on the row. */
export function isSnippetWorthShowing(snippet: string | undefined, title: string): snippet is string {
  if (!snippet || !snippet.includes(SNIPPET_MATCH_START)) {
    return false;
  }
  const plain = snippet.replaceAll(SNIPPET_MATCH_START, "").replaceAll(SNIPPET_MATCH_END, "").trim();
  return plain !== title.trim();
}
