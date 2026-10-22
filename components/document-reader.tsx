"use client";

import Link from "next/link";
import { ArrowLeft, ArrowUpRight, BookOpenText, Check, CopySimple, DownloadSimple, FileImage, FilePdf, FileText, List, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useMemo, useState, type ElementType, type ReactNode } from "react";

import { EmbeddedFileReaderShell } from "@/components/embedded-file-reader-shell";
import { WikiBrandLoader } from "@/components/wiki-brand-loader";
import { apiText, apiUrl } from "@/lib/wiki-api";
import { getCategoryPath, LUMIERE_ROOT_CATEGORY_LABEL, formatBytes } from "@/lib/wiki-formatters";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import { useWikiWorkspaceQuery } from "@/lib/wiki-queries";
import type { WikiDocument } from "@/lib/wiki-types";

type DocumentReaderProps = {
  documentId: string;
  embedded?: boolean;
};

export function DocumentReader({ documentId, embedded = false }: DocumentReaderProps) {
  const workspaceQuery = useWikiWorkspaceQuery(true);
  const document = workspaceQuery.data?.documents.find((item) => item.id === documentId) ?? null;
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [document?.id]);

  useEffect(() => {
    if (!document || document.documentType !== "markdown") {
      setMarkdown(null);
      setContentError(null);
      setContentLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setContentLoading(true);
    setContentError(null);
    void apiText(`/wiki/documents/${encodeURIComponent(document.id)}/content`, { signal: controller.signal })
      .then(setMarkdown)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          const message = wikiErrorMessage(error, "Không thể đọc tệp Markdown.");
          setContentError(message);
          showWikiToast(message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setContentLoading(false);
        }
      });
    return () => controller.abort();
  }, [document]);

  const categoryPath = useMemo(
    () => document ? getCategoryPath(workspaceQuery.data?.categories ?? [], document.categoryId) : [],
    [document, workspaceQuery.data?.categories],
  );

  if (workspaceQuery.isPending) {
    return <main className={embedded ? "document-reader-embedded document-reader-loading" : "archify-page archify-page-loading"}><WikiBrandLoader label="Đang mở tệp..." /></main>;
  }

  if (workspaceQuery.isError || !document) {
    return (
      <main className={embedded ? "document-reader-embedded document-reader-error-page" : "archify-page archify-page-loading"}>
        <section className="archify-reader-error" aria-labelledby="document-reader-error-title">
          <WarningCircle size={34} weight="duotone" aria-hidden="true" />
          <p className="archify-reader-error-eyebrow">Không thể mở tệp</p>
          <h1 id="document-reader-error-title">Tệp không khả dụng</h1>
          <p>{embedded ? "Đóng cửa sổ để quay lại Explorer và thử lại." : "Vui lòng quay lại Explorer và thử lại."}</p>
          {!embedded ? <Link className="wiki-primary-button" href="/explorer">Về Explorer</Link> : null}
        </section>
      </main>
    );
  }

  const contentUrl = apiUrl(`/wiki/documents/${encodeURIComponent(document.id)}/content`);
  const downloadUrl = apiUrl(`/wiki/documents/${encodeURIComponent(document.id)}/download`);
  const documentLabel = document.documentType === "pdf"
    ? "PDF"
    : document.documentType === "image"
      ? "Hình ảnh"
      : "Markdown";
  const documentIcon = document.documentType === "pdf"
    ? <FilePdf size={28} weight="duotone" aria-hidden="true" />
    : document.documentType === "image"
      ? <FileImage size={28} weight="duotone" aria-hidden="true" />
      : <FileText size={28} weight="duotone" aria-hidden="true" />;

  const contentSurface = document.documentType === "pdf" ? (
    <section className="document-reader-pdf-shell" aria-label="Trình đọc PDF">
      <iframe className="document-reader-pdf" title={`${document.title} PDF`} src={contentUrl} />
    </section>
  ) : document.documentType === "image" ? (
    <section className="document-reader-image-shell" aria-label={`Trình đọc hình ảnh ${document.title}`}>
      {imageError ? (
        <section className="document-reader-error" role="alert">
          <WarningCircle size={28} weight="duotone" aria-hidden="true" />
          <p>Không thể hiển thị hình ảnh này. Bạn có thể tải tệp gốc để mở bằng ứng dụng khác.</p>
        </section>
      ) : (
        <div className="document-reader-image-canvas">
          <img
            className="document-reader-image"
            src={contentUrl}
            alt={document.title}
            onError={() => setImageError(true)}
          />
        </div>
      )}
    </section>
  ) : contentLoading ? (
    <div className="document-reader-loading"><WikiBrandLoader label="Đang đọc Markdown..." /></div>
  ) : contentError ? (
    <section className="document-reader-error" role="alert"><WarningCircle size={28} weight="duotone" aria-hidden="true" /><p>{contentError}</p></section>
  ) : (
    <MarkdownDocumentPreview content={markdown ?? ""} />
  );

  if (embedded) {
    return (
      <EmbeddedFileReaderShell
        title={document.title}
        typeLabel={documentLabel}
        sizeLabel={formatBytes(document.sizeBytes)}
        icon={documentIcon}
        downloadUrl={downloadUrl}
        downloadName={document.originalFileName}
        downloadAriaLabel={`Tải tệp gốc ${document.originalFileName}`}
        openUrl={document.documentType === "pdf" ? contentUrl : undefined}
        openAriaLabel={`Mở ${document.title} trong tab mới`}
      >
        {contentSurface}
      </EmbeddedFileReaderShell>
    );
  }

  return (
    <main className="document-reader-page">
      <header className="document-reader-header">
        <div className="document-reader-header-copy">
          <Link className="document-reader-back" href="/explorer">
            <ArrowLeft size={18} weight="bold" aria-hidden="true" />
            <span>Về Explorer</span>
          </Link>
          <div className="document-reader-breadcrumb" aria-label="Vị trí tệp">
            <span>{LUMIERE_ROOT_CATEGORY_LABEL}</span>
            {categoryPath.map((category) => <span key={category.id}>/ {category.label}</span>)}
          </div>
          <div className="document-reader-title-line">
            {documentIcon}
            <div>
              <p className="wiki-eyebrow">{documentLabel}</p>
              <h1 title={document.title}>{document.title}</h1>
            </div>
          </div>
          <p className="document-reader-original-file" title={document.originalFileName}>
            <span>Tệp gốc</span>
            <code>{document.originalFileName}</code>
          </p>
        </div>
        <div className="document-reader-actions">
          <span className="document-reader-size">{formatBytes(document.sizeBytes)}</span>
          {document.documentType === "pdf" ? (
            <a className="wiki-secondary-button" href={contentUrl} target="_blank" rel="noreferrer">
              <ArrowUpRight size={18} weight="bold" aria-hidden="true" />
              Mở tab mới
            </a>
          ) : null}
          <a className="wiki-secondary-button" href={downloadUrl} download={document.originalFileName} aria-label={`Tải tệp gốc ${document.originalFileName}`}>
            <DownloadSimple size={18} weight="duotone" aria-hidden="true" />
            Tải tệp
          </a>
        </div>
      </header>
      {contentSurface}
    </main>
  );
}

type MarkdownBlock =
  | { kind: "heading"; level: number; text: string; id?: string }
  | { kind: "paragraph"; text: string }
  | { kind: "quote"; text: string }
  | { kind: "unordered-list"; items: string[] }
  | { kind: "ordered-list"; items: string[] }
  | { kind: "code"; text: string };

type MarkdownHeading = {
  id: string;
  level: number;
  text: string;
};

function parseMarkdownBlocks(content: string): MarkdownBlock[] {
  const lines = content.replaceAll("\r\n", "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }
    if (line.trim().startsWith("```")) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ kind: "code", text: code.join("\n") });
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
      index += 1;
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        quote.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      blocks.push({ kind: "quote", text: quote.join("\n") });
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\s*[-*+]\s+/, ""));
        index += 1;
      }
      blocks.push({ kind: "unordered-list", items });
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\s*\d+\.\s+/, ""));
        index += 1;
      }
      blocks.push({ kind: "ordered-list", items });
      continue;
    }
    const paragraph: string[] = [line.trim()];
    index += 1;
    while (index < lines.length && lines[index].trim() && !/^(#{1,6})\s+/.test(lines[index]) && !lines[index].trim().startsWith("```") && !/^\s*[-*+]\s+/.test(lines[index]) && !/^\s*\d+\.\s+/.test(lines[index]) && !/^\s*>\s?/.test(lines[index])) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push({ kind: "paragraph", text: paragraph.join("\n") });
  }
  return blocks;
}

function inlineMarkdown(value: string, keyPrefix: string): ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(value))) {
    if (match.index > lastIndex) nodes.push(value.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith("**") || token.startsWith("__")) {
      nodes.push(<strong key={`${keyPrefix}-strong-${index}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      nodes.push(<code key={`${keyPrefix}-code-${index}`}>{token.slice(1, -1)}</code>);
    } else {
      const link = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (link) nodes.push(<a key={`${keyPrefix}-link-${index}`} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>);
    }
    lastIndex = match.index + token.length;
    index += 1;
  }
  if (lastIndex < value.length) nodes.push(value.slice(lastIndex));
  return nodes;
}

function markdownHeadingId(value: string, index: number, seen: Map<string, number>) {
  const base = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || `section-${index + 1}`;
  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}

function prepareMarkdownDocument(content: string) {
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

function MarkdownDocumentPreview({ content }: { content: string }) {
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

function MarkdownCodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const copyCode = async () => {
    if (!navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="document-markdown-code-block">
      <div className="document-markdown-code-toolbar">
        <span>Code</span>
        <button type="button" onClick={() => void copyCode()} aria-label="Sao chép đoạn mã">
          {copied ? <Check size={15} aria-hidden="true" /> : <CopySimple size={15} aria-hidden="true" />}
          {copied ? "Đã sao chép" : "Sao chép"}
        </button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
}
