"use client";

import { Blueprint } from "@phosphor-icons/react";
import { useMemo } from "react";

type FlowPlayerEmptyState = {
  title: string;
  description: string;
};

type FlowPlayerProps = {
  ariaLabel: string;
  title: string;
  toolbarLabel: string;
  entrypointLabel?: string;
  src?: string;
  srcDoc?: string;
  frameClassName?: string;
  emptyState?: FlowPlayerEmptyState;
};

const EMBED_ZOOM_CONTROLS_STYLE = `
<style data-lumiere-flow-player-controls>
  html[data-embed="true"] .diagram-nav {
    display: inline-flex !important;
  }

  html[data-embed="true"] .diagram-nav > button:not([data-view]) {
    display: none !important;
  }
</style>`;

function withEmbedParam(source: string) {
  const hashIndex = source.indexOf("#");
  const sourceWithoutHash = hashIndex === -1 ? source : source.slice(0, hashIndex);
  const hash = hashIndex === -1 ? "" : source.slice(hashIndex);
  const separator = sourceWithoutHash.includes("?") ? "&" : "?";

  return `${sourceWithoutHash}${separator}embed=1&controls=zoom${hash}`;
}

function withEmbedMode(source: string) {
  const embeddedSource = source.replace(/<html\b([^>]*)>/i, (openingTag, attributes: string) => {
    if (/\bdata-embed\s*=/i.test(attributes)) {
      return openingTag.replace(/data-embed\s*=\s*(["'])[^"']*\1/i, 'data-embed="true"');
    }

    return `<html${attributes} data-embed="true">`;
  });

  if (embeddedSource.includes("data-lumiere-flow-player-controls")) {
    return embeddedSource;
  }

  return embeddedSource.replace(/<\/head>/i, `${EMBED_ZOOM_CONTROLS_STYLE}</head>`);
}

export function FlowPlayer({
  ariaLabel,
  title,
  toolbarLabel,
  entrypointLabel,
  src,
  srcDoc,
  frameClassName,
  emptyState,
}: FlowPlayerProps) {
  const embeddedSrc = useMemo(() => (src ? withEmbedParam(src) : undefined), [src]);
  const embeddedSrcDoc = useMemo(() => (srcDoc ? withEmbedMode(srcDoc) : undefined), [srcDoc]);
  const hasSource = Boolean(embeddedSrc || embeddedSrcDoc);

  return (
    <div className="wiki-admin-flow-player" aria-label={ariaLabel}>
      <div className="wiki-admin-flow-player-toolbar">
        <span>
          <Blueprint size={20} weight="duotone" aria-hidden="true" />
          {toolbarLabel}
        </span>
        <small>{entrypointLabel ?? "Chưa có tệp HTML"}</small>
      </div>
      {hasSource ? (
        <iframe
          className={`wiki-admin-flow-player-frame${frameClassName ? ` ${frameClassName}` : ""}`}
          title={title}
          src={embeddedSrc}
          srcDoc={embeddedSrcDoc}
          sandbox="allow-scripts"
          loading={embeddedSrcDoc ? "eager" : "lazy"}
          allowFullScreen
        />
      ) : (
        <div className="wiki-admin-flow-player-empty">
          <Blueprint size={34} weight="duotone" aria-hidden="true" />
          <strong>{emptyState?.title ?? "Tệp Archify chưa khả dụng"}</strong>
          <span>{emptyState?.description ?? "Không có dữ liệu để hiển thị bản xem trước."}</span>
        </div>
      )}
    </div>
  );
}
