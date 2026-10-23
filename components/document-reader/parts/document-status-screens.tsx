import Link from "next/link";
import { WarningCircle } from "@phosphor-icons/react";

import { WikiBrandLoader } from "@/components/wiki-brand-loader";

export function DocumentLoadingScreen({ embedded }: { embedded: boolean }) {
  return (
    <main className={embedded ? "document-reader-embedded document-reader-loading" : "archify-page archify-page-loading"}><WikiBrandLoader label="Đang mở tệp..." /></main>
  );
}

export function DocumentErrorScreen({ embedded }: { embedded: boolean }) {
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
