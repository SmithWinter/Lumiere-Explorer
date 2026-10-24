import { BadRequestException } from "@nestjs/common";
import path from "node:path";
import type { DocumentType } from "../../common/types";
import { isDocumentStorageKeySafe } from "../../common/document-file";
import { documents, flows } from "../../database/schema";
import { wikiDataDirectory } from "../../common/storage-path";
import { isSupportedFlowStorageKey } from "../files/archify/flow-file-name";

export class WikiStorage {
  readonly flowOperations = new Set<string>();

  documentStorageDirectory() {
    return path.join(wikiDataDirectory(), "documents");
  }

  documentStoragePath(storageKey: string, documentType: DocumentType) {
    if (!isDocumentStorageKeySafe(storageKey, documentType)) {
      throw new BadRequestException("Đường dẫn File không hợp lệ.");
    }
    return path.join(this.documentStorageDirectory(), storageKey);
  }

  storageDirectory() {
    return path.join(wikiDataDirectory(), "flows");
  }

  extractedDirectory(flowId: string) {
    if (path.basename(flowId) !== flowId || flowId.includes("\\") || flowId.includes("..")) {
      throw new BadRequestException("Đường dẫn File Archify không hợp lệ.");
    }
    return path.join(this.storageDirectory(), flowId);
  }

  storagePath(storageKey: string) {
    const fileName = path.basename(storageKey);
    if (!isSupportedFlowStorageKey(storageKey)) {
      throw new BadRequestException("Đường dẫn File Archify không hợp lệ.");
    }
    return path.join(this.storageDirectory(), fileName);
  }
}
