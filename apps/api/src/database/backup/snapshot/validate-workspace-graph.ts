import { BackupContractException } from "../shared/backup-errors";
import type {
  WorkspaceBackupCategory,
  WorkspaceBackupDocument,
  WorkspaceBackupFlow,
} from "../shared/backup-types";

export function validateWorkspaceGraph(
  categories: WorkspaceBackupCategory[],
  flows: WorkspaceBackupFlow[],
  documents: WorkspaceBackupDocument[],
) {
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  if (categoryById.size !== categories.length || categories.some((category) => !category.id.trim())) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây Folder chứa ID trùng lặp hoặc rỗng.");
  }

  for (const category of categories) {
    if (category.parentId && !categoryById.has(category.parentId)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây Folder chứa Folder cha không tồn tại.");
    }

    const visited = new Set<string>();
    let current: WorkspaceBackupCategory | undefined = category;
    while (current?.parentId) {
      if (visited.has(current.id)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây Folder chứa vòng lặp không hợp lệ.");
      }
      visited.add(current.id);
      current = categoryById.get(current.parentId);
    }
  }

  const flowById = new Map(flows.map((flow) => [flow.id, flow]));
  if (flowById.size !== flows.length || flows.some((flow) => !flow.id.trim())) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây File Archify chứa ID trùng lặp hoặc rỗng.");
  }
  for (const flow of flows) {
    if (flow.categoryId && !categoryById.has(flow.categoryId)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "File Archify đang trỏ tới Folder không tồn tại.");
    }
  }

  const documentById = new Map(documents.map((document) => [document.id, document]));
  if (documentById.size !== documents.length || documents.some((document) => !document.id.trim())) {
    throw new BackupContractException("BACKUP_PREVIEW_INVALID", "Cây File chứa ID trùng lặp hoặc rỗng.");
  }
  for (const document of documents) {
    if (document.categoryId && !categoryById.has(document.categoryId)) {
      throw new BackupContractException("BACKUP_PREVIEW_INVALID", "File đang trỏ tới Folder không tồn tại.");
    }
  }
}
