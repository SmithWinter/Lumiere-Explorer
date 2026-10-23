import { Injectable } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { DatabaseService } from "../database/database.service";
import type { AuthUser } from "../common/types";
import { ExpensiveOperationGate } from "../common/expensive-operation-gate";
import { documents } from "../database/schema";
import { ZipService } from "./zip/zip.service";
import { SearchIndexService } from "./search/search-index.service";
import { VersionService } from "./versions/version.service";
import { MAX_MARKDOWN_DOCUMENT_BYTES } from "./uploads/upload-limits";
import type { CreateCategoryDto } from "./dto/create-category.dto";
import type { UpdateCategoryDto } from "./dto/update-category.dto";
import type { UpdateFlowDetailsDto } from "./dto/update-flow-details.dto";
import type { PasteItemsDto } from "./dto/paste-items.dto";
import type { CreateMarkdownDocumentDto } from "./dto/create-markdown-document.dto";
import type { UpdateDocumentDto } from "./dto/update-document.dto";
import type { UploadDocumentDto } from "./dto/upload-document.dto";

import type { WikiContext } from "./shared/wiki-context";
import { WikiStorage } from "./shared/wiki-storage";
import { WorkspaceSnapshot } from "./shared/workspace-snapshot";
import { FolderDomain } from "./folders/folder-domain";
import { FileDomain } from "./files/file-domain";
import { TrashDomain } from "./trash/trash-domain";
import { PasteDomain } from "./paste/paste-domain";
import { WikiTrashSnapshot } from "./shared/wiki-records";

export { MAX_MARKDOWN_DOCUMENT_BYTES } from "./uploads/upload-limits";
export type { WikiTrashSnapshot } from "./shared/wiki-records";
export { MAX_DOCUMENT_UPLOAD_BYTES } from "./files/documents/document-files.shared";

@Injectable()
export class WikiService {
  private readonly storage: WikiStorage;
  private readonly workspace: WorkspaceSnapshot;
  private readonly folders: FolderDomain;
  private readonly files: FileDomain;
  private readonly trash: TrashDomain;
  private readonly paste: PasteDomain;

  constructor(
    private readonly database: DatabaseService,
    private readonly zipService: ZipService,
    private readonly expensiveOperationGate: ExpensiveOperationGate,
    private readonly searchIndex: SearchIndexService,
    private readonly versionService: VersionService,
    private readonly auditService: AuditService,
  ) {
    this.storage = new WikiStorage();
    this.workspace = new WorkspaceSnapshot(this.database);
    const context: WikiContext = {
      database: this.database,
      zipService: this.zipService,
      expensiveOperationGate: this.expensiveOperationGate,
      searchIndex: this.searchIndex,
      versionService: this.versionService,
      auditService: this.auditService,
      storage: this.storage,
      workspace: this.workspace,
    };
    this.folders = new FolderDomain(context);
    this.files = new FileDomain(context, this.folders);
    this.trash = new TrashDomain(context, this.files);
    this.paste = new PasteDomain(context);
  }

  getWorkspace(user: AuthUser) {
    return this.workspace.getWorkspace(user);
  }

  invalidateWorkspaceCache() {
    return this.workspace.invalidateWorkspaceCache();
  }

  createCategory(user: AuthUser, input: CreateCategoryDto) {
    return this.folders.createCategory(user, input);
  }

  assertCategoryExists(categoryId: string | null) {
    return this.folders.assertCategoryExists(categoryId);
  }

  findUploadConflictAtPath(
    targetCategoryId: string | null,
    categoryPath: string[],
    originalFileName: string,
  ) {
    return this.folders.findUploadConflictAtPath(targetCategoryId, categoryPath, originalFileName);
  }

  ensureCategoryPath(user: AuthUser, parentId: string | null, labels: string[]) {
    return this.folders.ensureCategoryPath(user, parentId, labels);
  }

  updateCategory(user: AuthUser, categoryId: string, input: UpdateCategoryDto) {
    return this.folders.updateCategory(user, categoryId, input);
  }

  getTrash(): WikiTrashSnapshot {
    return this.trash.getTrash();
  }

  async deleteCategory(user: AuthUser, categoryId: string) {
    return this.folders.deleteCategory(user, categoryId);
  }

  async restoreTrashItem(user: AuthUser, kind: "category" | "flow" | "document", id: string) {
    return this.trash.restoreTrashItem(user, kind, id);
  }

  async purgeTrashItem(user: AuthUser, kind: "category" | "flow" | "document", id: string) {
    return this.trash.purgeTrashItem(user, kind, id);
  }

  async emptyTrash(user: AuthUser) {
    return this.trash.emptyTrash(user);
  }

  async purgeCategory(user: AuthUser, categoryId: string) {
    return this.trash.purgeCategory(user, categoryId);
  }

  async createMarkdownDocument(user: AuthUser, input: CreateMarkdownDocumentDto) {
    return this.files.documents.createMarkdownDocument(user, input);
  }

  async uploadDocument(user: AuthUser, input: UploadDocumentDto, file: Express.Multer.File) {
    return this.files.documents.uploadDocument(user, input, file);
  }

  async updateDocument(user: AuthUser, documentId: string, input: UpdateDocumentDto) {
    return this.files.documents.updateDocument(user, documentId, input);
  }

  async deleteDocument(user: AuthUser, documentId: string) {
    return this.files.documents.deleteDocument(user, documentId);
  }

  async purgeDocument(user: AuthUser, documentId: string) {
    return this.files.documents.purgeDocument(user, documentId);
  }

  async restoreDocumentVersion(user: AuthUser, documentId: string, versionId: string) {
    return this.files.documents.restoreDocumentVersion(user, documentId, versionId);
  }

  async getDocumentFile(documentId: string) {
    return this.files.documents.getDocumentFile(documentId);
  }

  async deleteFlow(user: AuthUser, flowId: string) {
    return this.files.archifyLifecycle.deleteFlow(user, flowId);
  }

  async purgeFlow(user: AuthUser, flowId: string) {
    return this.files.archifyLifecycle.purgeFlow(user, flowId);
  }

  async restoreFlowVersion(user: AuthUser, flowId: string, versionId: string) {
    return this.files.archifyLifecycle.restoreFlowVersion(user, flowId, versionId);
  }

  async createFlow(user: AuthUser, input: { title: string; categoryId?: string | null; file: Express.Multer.File; overwrite?: boolean }) {
    return this.files.archify.createFlow(user, input);
  }

  async inspectFlow(file: Express.Multer.File) {
    return this.files.archify.inspectFlow(file);
  }

  async updateFlow(user: AuthUser, flowId: string, input: { file: Express.Multer.File }) {
    return this.files.archify.updateFlow(user, flowId, input);
  }

  async updateFlowDetails(user: AuthUser, flowId: string, input: UpdateFlowDetailsDto) {
    return this.files.archify.updateFlowDetails(user, flowId, input);
  }

  async pasteItems(user: AuthUser, input: PasteItemsDto) {
    return this.paste.pasteItems(user, input);
  }

  async extractExistingFlow(user: AuthUser, flowId: string) {
    return this.files.archify.extractExistingFlow(user, flowId);
  }

  async getFlowArchive(flowId: string) {
    return this.files.archify.getFlowArchive(flowId);
  }

  async getFlowEntrypoint(flowId: string, options: { showZoomControls?: boolean } = {}) {
    return this.files.archify.getFlowEntrypoint(flowId, options);
  }
}
