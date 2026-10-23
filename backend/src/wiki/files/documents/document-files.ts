import { AuditService } from "../../../audit/audit.service";
import { DatabaseService } from "../../../database/database.service";
import { SearchIndexService } from "../../search/search-index.service";
import { VersionService } from "../../versions/version.service";
import type { WikiContext } from "../../shared/wiki-context";
import type { WikiStorage } from "../../shared/wiki-storage";
import type { WorkspaceSnapshot } from "../../shared/workspace-snapshot";
import type { FolderDomain } from "../../folders/folder-domain";
import { createMarkdownDocument } from "./operations/create-markdown-document";
import { uploadDocument } from "./operations/upload-document";
import { updateDocument } from "./operations/update-document";
import { deleteDocument } from "./operations/delete-document";
import { purgeDocument } from "./operations/purge-document";
import { restoreDocumentVersion } from "./operations/restore-document-version";
import { getDocumentFile } from "./operations/get-document-file";
import { createDocumentFile } from "./operations/create-document-file";
import { replaceDocumentFile } from "./operations/replace-document-file";
import { normalizeDocumentTitle } from "./operations/normalize-document-title";
import { normalizeDocumentCategoryId } from "./operations/normalize-document-category-id";
import { documentTitleFromFileName } from "./operations/document-title-from-file-name";
import { safeDocumentFileStem } from "./operations/safe-document-file-stem";
import { safeOriginalDocumentFileName } from "./operations/safe-original-document-file-name";
import { validateMarkdownContent } from "./operations/validate-markdown-content";
import { validateUploadedDocument } from "./operations/validate-uploaded-document";
import { writeDocumentContent } from "./operations/write-document-content";

export class DocumentFiles {
  readonly database: DatabaseService;
  readonly searchIndex: SearchIndexService;
  readonly versionService: VersionService;
  readonly auditService: AuditService;
  readonly storage: WikiStorage;
  readonly workspace: WorkspaceSnapshot;
  readonly folders: FolderDomain;

  constructor(context: WikiContext, folders: FolderDomain) {
    this.database = context.database;
    this.searchIndex = context.searchIndex;
    this.versionService = context.versionService;
    this.auditService = context.auditService;
    this.storage = context.storage;
    this.workspace = context.workspace;
    this.folders = folders;
  }

  createMarkdownDocument = createMarkdownDocument;
  uploadDocument = uploadDocument;
  updateDocument = updateDocument;
  deleteDocument = deleteDocument;
  purgeDocument = purgeDocument;
  restoreDocumentVersion = restoreDocumentVersion;
  getDocumentFile = getDocumentFile;
  createDocumentFile = createDocumentFile;
  replaceDocumentFile = replaceDocumentFile;
  normalizeDocumentTitle = normalizeDocumentTitle;
  normalizeDocumentCategoryId = normalizeDocumentCategoryId;
  documentTitleFromFileName = documentTitleFromFileName;
  safeDocumentFileStem = safeDocumentFileStem;
  safeOriginalDocumentFileName = safeOriginalDocumentFileName;
  validateMarkdownContent = validateMarkdownContent;
  validateUploadedDocument = validateUploadedDocument;
  writeDocumentContent = writeDocumentContent;
}
