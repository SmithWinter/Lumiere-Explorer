import { Blueprint, FolderOpen } from "@phosphor-icons/react";

import type { PastePreviewEntry } from "@/lib/wiki-paste";

type PasteConfirmationDetailsProps = {
  destinationLabel: string;
  entries: PastePreviewEntry[];
  categoryCount: number;
  flowCount: number;
};

export function PasteConfirmationDetails({
  destinationLabel,
  entries,
  categoryCount,
  flowCount,
}: PasteConfirmationDetailsProps) {
  return (
    <div className="wiki-paste-confirm-details">
      <div className="wiki-paste-confirm-destination">
        <span>Đích đến</span>
        <strong>{destinationLabel}</strong>
      </div>
      <div className="wiki-paste-confirm-list-heading">
        <strong>Danh sách item bị ảnh hưởng</strong>
        <span>{categoryCount} thư mục · {flowCount} tệp</span>
      </div>
      <ul className="wiki-paste-confirm-list" aria-label="Danh sách item bị ảnh hưởng">
        {entries.map((entry) => (
          <li
            className="wiki-paste-confirm-list-item"
            key={`${entry.kind}:${entry.id}`}
            style={{ paddingLeft: `${10 + entry.depth * 20}px` }}
          >
            {entry.kind === "category" ? (
              <FolderOpen size={19} weight="duotone" aria-hidden="true" />
            ) : (
              <Blueprint size={19} weight="duotone" aria-hidden="true" />
            )}
            <span>
              <strong>{entry.label}</strong>
              <small>{entry.kind === "category" ? "Thư mục" : `Tệp · ${entry.locationLabel}`}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
