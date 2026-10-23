export type MarkdownBlock =
  | { kind: "heading"; level: number; text: string; id?: string }
  | { kind: "paragraph"; text: string }
  | { kind: "quote"; text: string }
  | { kind: "unordered-list"; items: string[] }
  | { kind: "ordered-list"; items: string[] }
  | { kind: "code"; text: string };

export type MarkdownHeading = {
  id: string;
  level: number;
  text: string;
};
