import { WikiBrandLoader } from "@/components/wiki-brand-loader";

export function WorkspaceLoadingScreen({ label }: { label: string }) {
  return <div className="wiki-loading-screen"><WikiBrandLoader label={label} /></div>;
}

export function WorkspaceErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="wiki-loading-screen">
      <p>Không thể tải dữ liệu Lumiere Explorer.</p>
      <button className="wiki-primary-button" type="button" onClick={onRetry}>Thử lại</button>
    </div>
  );
}
