import { isSnippetWorthShowing, splitSearchSnippet } from "@/lib/wiki-search-snippet";

type SearchSnippetProps = {
  snippet?: string;
  title: string;
};

/** The part of the content or Folder path that matched, with the matched words highlighted. */
export function SearchSnippet({ snippet, title }: SearchSnippetProps) {
  if (!isSnippetWorthShowing(snippet, title)) {
    return null;
  }
  return (
    <small className="wiki-directory-snippet">
      {splitSearchSnippet(snippet).map((part, index) => (
        part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>
      ))}
    </small>
  );
}
