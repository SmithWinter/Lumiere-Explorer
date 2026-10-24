import { Blueprint, BookOpenText, FolderOpen, WarningCircle } from "@phosphor-icons/react";

import type { WikiCategoryDeleteImpact } from "@/lib/wiki-category-delete-impact";
import type { UploadedFlow, WikiCategory, WikiDocument } from "@/lib/wiki-types";

type CategoryDeleteConfirmationDetailsProps = {
  categories: WikiCategory[];
  impact: WikiCategoryDeleteImpact;
  directlyDeletedFlows?: UploadedFlow[];
  directlyDeletedDocuments?: WikiDocument[];
};

export function CategoryDeleteConfirmationDetails({
  categories,
  impact,
  directlyDeletedFlows = [],
  directlyDeletedDocuments = [],
}: CategoryDeleteConfirmationDetailsProps) {
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const selectedCategoryIds = new Set(impact.categories.map((category) => category.id));
  const affectedCategories = [...impact.categories, ...impact.descendantCategories];
  const categoryDepth = (category: WikiCategory) => {
    let depth = 0;
    const visited = new Set<string>();
    let current = category;
    while (current.parentId && !selectedCategoryIds.has(current.parentId) && !visited.has(current.id)) {
      visited.add(current.id);
      const parent = categoryById.get(current.parentId);
      if (!parent) {
        break;
      }
      depth += 1;
      current = parent;
    }
    return depth;
  };
  const orderedCategories = [...affectedCategories].sort((left, right) => {
    const depthDifference = categoryDepth(left) - categoryDepth(right);
    return depthDifference || left.label.localeCompare(right.label, "vi", { sensitivity: "base" });
  });
  const affectedFileCount = impact.flows.length + impact.documents.length + directlyDeletedFlows.length + directlyDeletedDocuments.length;
  const totalAffectedCount = affectedCategories.length + affectedFileCount;

  return (
    <div className="wiki-category-delete-confirm-details">
      <div className="wiki-audit-terminal wiki-backup-terminal wiki-category-delete-terminal" aria-label="Danh sách mục sẽ vào Thùng rác">
        <div className="wiki-audit-terminal-bar" aria-hidden="true"><span /><span /><span /><code>trash://confirm</code></div>
        <div className="wiki-backup-terminal-command">
          <span className="wiki-audit-terminal-command-prompt" aria-hidden="true">$</span>
          <code>trash move --scope selection --confirm</code>
          <span className="wiki-audit-terminal-command-status is-paused">ĐANG CHỜ</span>
        </div>
        <div className="wiki-backup-terminal-output wiki-category-delete-terminal-output">
          <div className="wiki-category-delete-warning" role="alert">
            <WarningCircle size={22} weight="duotone" aria-hidden="true" />
            <div>
              <strong>Thư mục sẽ được chuyển vào Thùng rác.</strong>
              <span>Toàn bộ thư mục con và tệp trong cây vẫn giữ nguyên vị trí, có thể khôi phục từ Thùng rác.</span>
            </div>
          </div>
          <div className="wiki-category-delete-terminal-heading">
            <strong>Danh sách mục sẽ vào Thùng rác</strong>
            <span>{totalAffectedCount} mục · {affectedCategories.length} thư mục · {affectedFileCount} tệp</span>
          </div>
          {totalAffectedCount > 0 ? (
            <ul className="wiki-category-delete-terminal-list" aria-label="Các mục bị ảnh hưởng">
              {orderedCategories.map((category) => (
                <li className="wiki-category-delete-terminal-row" key={`category:${category.id}`} style={{ paddingLeft: `${8 + categoryDepth(category) * 20}px` }}>
                  <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
                  <FolderOpen size={18} weight="duotone" aria-hidden="true" />
                  <span>
                    <strong>{category.label}</strong>
                    <small>{categoryDepth(category) === 0 ? "Thư mục được chọn" : "Thư mục con"}</small>
                  </span>
                </li>
              ))}
              {impact.flows.map((flow) => (
                <li className="wiki-category-delete-terminal-row" key={`flow:${flow.id}`} style={{ paddingLeft: `${28 + (flow.categoryId && categoryById.has(flow.categoryId) ? categoryDepth(categoryById.get(flow.categoryId) as WikiCategory) : 0) * 20}px` }}>
                  <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
                  <Blueprint size={18} weight="duotone" aria-hidden="true" />
                  <span>
                    <strong>{flow.title}</strong>
                    <small>Tệp Archify · {flow.originalFileName} · {flow.fileNames.length} tệp bên trong</small>
                  </span>
                </li>
              ))}
              {impact.documents.map((document) => (
                <li className="wiki-category-delete-terminal-row" key={`document:${document.id}`} style={{ paddingLeft: `${28 + (document.categoryId && categoryById.has(document.categoryId) ? categoryDepth(categoryById.get(document.categoryId) as WikiCategory) : 0) * 20}px` }}>
                  <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
                  <BookOpenText size={18} weight="duotone" aria-hidden="true" />
                  <span>
                    <strong>{document.title}</strong>
                    <small>Tệp {document.documentType === "pdf" ? "PDF" : document.documentType === "image" ? "Hình ảnh" : "Markdown"} · {document.originalFileName}</small>
                  </span>
                </li>
              ))}
              {directlyDeletedFlows.map((flow) => (
                <li className="wiki-category-delete-terminal-row" key={`direct-flow:${flow.id}`} style={{ paddingLeft: "8px" }}>
                  <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
                  <Blueprint size={18} weight="duotone" aria-hidden="true" />
                  <span>
                    <strong>{flow.title}</strong>
                    <small>Tệp được chọn trực tiếp · {flow.originalFileName}</small>
                  </span>
                </li>
              ))}
              {directlyDeletedDocuments.map((document) => (
                <li className="wiki-category-delete-terminal-row" key={`direct-document:${document.id}`} style={{ paddingLeft: "8px" }}>
                  <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
                  <BookOpenText size={18} weight="duotone" aria-hidden="true" />
                  <span>
                    <strong>{document.title}</strong>
                    <small>Tệp được chọn trực tiếp · {document.originalFileName}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="wiki-audit-terminal-state">Không có tệp hoặc thư mục con trong cây này.</div>
          )}
        </div>
      </div>
    </div>
  );
}
