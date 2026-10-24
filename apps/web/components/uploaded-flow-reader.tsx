"use client";

import Link from "next/link";
import { Blueprint } from "@phosphor-icons/react";
import { useEffect } from "react";

import { EmbeddedFileReaderShell } from "@/components/embedded-file-reader-shell";
import { FlowContextSidebar } from "@/components/flow-context-sidebar";
import { WikiBrandLoader } from "@/components/wiki-brand-loader";
import { apiUrl } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { formatBytes, getCategoryPath, LUMIERE_ROOT_CATEGORY_LABEL } from "@/lib/wiki-formatters";
import {
  LUMIERE_ROOT_CATEGORY_ID,
  type FlowContextCategorySegment,
} from "@/lib/wiki-flow-context-tree";
import { showWikiToast } from "@/lib/wiki-notifications";
import { useWikiWorkspaceQuery } from "@/lib/wiki-queries";

type UploadedFlowReaderProps = {
  flowId: string;
  embedded?: boolean;
};

function uploadedFlowCategoryPath(
  categories: Parameters<typeof getCategoryPath>[0],
  categoryId: string | null,
): FlowContextCategorySegment[] {
  return [
    { id: LUMIERE_ROOT_CATEGORY_ID, label: LUMIERE_ROOT_CATEGORY_LABEL },
    ...getCategoryPath(categories, categoryId).map((category) => ({
      id: category.id,
      label: category.label || category.slug || "Thư mục chưa đặt tên",
    })),
  ];
}

export function UploadedFlowReader({ flowId, embedded = false }: UploadedFlowReaderProps) {
  const workspaceQuery = useWikiWorkspaceQuery(true);
  const data = workspaceQuery.data;
  const flow = data?.flows.find((item) => item.id === flowId) ?? null;
  const flows = data?.flows ?? [];
  const categories = data?.categories ?? [];
  const hasError = Boolean(workspaceQuery.error) || Boolean(data && !flow);

  useEffect(() => {
    if (workspaceQuery.error) {
      showWikiToast(wikiErrorMessage(workspaceQuery.error, "Không thể mở tệp Archify."));
    } else if (data && !flow) {
      showWikiToast("Không tìm thấy tệp Archify.");
    }
  }, [data, flow, workspaceQuery.error]);

  if (workspaceQuery.isPending) {
    return (
      <main className={embedded ? "archify-page archify-page-embedded archify-page-loading" : "archify-page archify-page-loading"}>
        <WikiBrandLoader label="Đang mở tệp Archify..." />
      </main>
    );
  }

  if (hasError || !flow) {
    return (
      <main className={embedded ? "archify-page archify-page-embedded archify-page-loading" : "archify-page archify-page-loading"}>
        <section className="archify-reader-error" aria-labelledby="flow-reader-error-title">
          <p className="archify-reader-error-eyebrow">Không thể mở tệp Archify</p>
          <h1 id="flow-reader-error-title">Tệp Archify không khả dụng</h1>
          <p>{embedded ? "Đóng cửa sổ để quay lại danh sách và thử lại." : "Vui lòng quay lại danh sách và thử lại."}</p>
          {!embedded ? <Link className="wiki-primary-button" href="/explorer">Về danh sách tệp</Link> : null}
        </section>
      </main>
    );
  }

  const categoryPath = uploadedFlowCategoryPath(categories, flow.categoryId);
  const flowOptions = flows.map((item) => ({
    id: item.id,
    title: item.title,
    href: `/flows/uploaded/?flow=${encodeURIComponent(item.id)}`,
    categoryPath: uploadedFlowCategoryPath(categories, item.categoryId),
  }));

  const viewUrl = apiUrl(`/wiki/flows/${encodeURIComponent(flow.id)}/view`);
  const downloadUrl = apiUrl(`/wiki/flows/${encodeURIComponent(flow.id)}/download`);
  const frame = (
    <iframe
      className={`archify-frame${embedded ? " archify-frame-embedded" : ""}`}
      title={`${flow.title} · Tệp Archify`}
      src={viewUrl}
      loading="eager"
      sandbox="allow-scripts"
      allowFullScreen
    />
  );

  if (embedded) {
    return (
      <EmbeddedFileReaderShell
        title={flow.title}
        typeLabel="Archify"
        sizeLabel={formatBytes(flow.sizeBytes)}
        icon={<Blueprint size={28} weight="duotone" />}
        downloadUrl={downloadUrl}
        downloadName={flow.originalFileName}
        downloadAriaLabel={`Tải gói gốc ${flow.originalFileName}`}
        openUrl={viewUrl}
        openAriaLabel={`Mở ${flow.title} trong tab mới`}
      >
        <section className="archify-reader-preview-shell" aria-label={`Bản xem trước ${flow.title}`}>
          {frame}
        </section>
      </EmbeddedFileReaderShell>
    );
  }

  return (
    <main className="archify-page">
      <FlowContextSidebar
        title={flow.title}
        categoryPath={categoryPath}
        backHref="/"
        backLabel="Về danh sách tệp"
        currentFlowId={flow.id}
        flowOptions={flowOptions}
      />
      {frame}
    </main>
  );
}
