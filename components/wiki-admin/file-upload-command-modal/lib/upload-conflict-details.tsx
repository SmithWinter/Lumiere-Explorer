import type { WikiUploadConflict } from "@/lib/wiki-types";

export function uploadConflictDetails(conflicts: WikiUploadConflict[]) {
  return (
    <ul className="wiki-upload-conflict-list">
      {conflicts.map((conflict) => (
        <li key={`${conflict.kind}-${conflict.id}`}>
          <strong>{conflict.fileName}</strong>
          <span>{conflict.incomingPath ? `Tải lên từ ${conflict.incomingPath} · ` : ""}{conflict.folderLabel}</span>
        </li>
      ))}
    </ul>
  );
}
