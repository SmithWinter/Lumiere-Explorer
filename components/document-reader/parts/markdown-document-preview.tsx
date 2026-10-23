import { BookOpenText, List } from "@phosphor-icons/react";
import { useMemo, type ElementType } from "react";

import { inlineMarkdown } from "../lib/inline-markdown";
import { prepareMarkdownDocument } from "../lib/prepare-markdown-document";
import { MarkdownCodeBlock } from "./markdown-code-block";

export function MarkdownDocumentPreview({ content }: { content: string }) {
  const { blocks, headings } = useMemo(() => prepareMarkdownDocument(content), [content]);
  const showOutline = headings.length > 1;
  return (
    <div className={`document-markdown-reader${showOutline ? " has-outline" : ""}`}>
      {showOutline ? (
        <aside className="document-reader-outline" aria-label="Mục lục tệp">
          <div className="document-reader-outline-heading">
            <List size={18} weight="duotone" aria-hidden="true" />
                <span>Trong tệp</span>
          </div>
          <nav className="document-reader-outline-nav">
            {headings.map((heading) => (
              <a
                key={heading.id}
                className={`document-reader-outline-link level-${Math.min(heading.level, 4)}`}
                href={`#${heading.id}`}
              >
                {heading.text}
              </a>
            ))}
          </nav>
        </aside>
      ) : null}
      <article className="document-markdown-preview" aria-label="Nội dung Markdown">
        <div className="document-markdown-meta">
          <span><BookOpenText size={18} weight="duotone" aria-hidden="true" /> Markdown</span>
          <span>{showOutline ? `${headings.length} mục` : "Văn bản thuần"}</span>
        </div>
        <div className="document-markdown-content">
          {blocks.map((block, index) => {
            const key = `markdown-block-${index}`;
            if (block.kind === "heading") {
              const Heading = `h${Math.min(block.level, 6)}` as ElementType;
              return <Heading id={block.id} key={key}>{inlineMarkdown(block.text, key)}</Heading>;
            }
            if (block.kind === "code") return <MarkdownCodeBlock key={key} code={block.text} />;
            if (block.kind === "quote") return <blockquote key={key}>{block.text.split("\n").map((line, lineIndex) => <span key={`${key}-${lineIndex}`}>{inlineMarkdown(line, `${key}-${lineIndex}`)}{lineIndex < block.text.split("\n").length - 1 ? <br /> : null}</span>)}</blockquote>;
            if (block.kind === "unordered-list") return <ul key={key}>{block.items.map((item, itemIndex) => <li key={`${key}-${itemIndex}`}>{inlineMarkdown(item, `${key}-${itemIndex}`)}</li>)}</ul>;
            if (block.kind === "ordered-list") return <ol key={key}>{block.items.map((item, itemIndex) => <li key={`${key}-${itemIndex}`}>{inlineMarkdown(item, `${key}-${itemIndex}`)}</li>)}</ol>;
            return <p key={key}>{block.text.split("\n").map((line, lineIndex) => <span key={`${key}-${lineIndex}`}>{inlineMarkdown(line, `${key}-${lineIndex}`)}{lineIndex < block.text.split("\n").length - 1 ? <br /> : null}</span>)}</p>;
          })}
        </div>
      </article>
    </div>
  );
}
