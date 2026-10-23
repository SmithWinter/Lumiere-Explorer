import { AuditService } from "../../../../audit/audit.service";
import { DatabaseService } from "../../../../database/database.service";
import { ExpensiveOperationGate } from "../../../../common/expensive-operation-gate";
import { ZipService } from "../../../zip/zip.service";
import { SearchIndexService } from "../../../search/search-index.service";
import { VersionService } from "../../../versions/version.service";
import type { WikiContext } from "../../../shared/wiki-context";
import type { WikiStorage } from "../../../shared/wiki-storage";
import type { WorkspaceSnapshot } from "../../../shared/workspace-snapshot";
import type { FolderDomain } from "../../../folders/folder-domain";
import { replaceExtractedDirectory } from "./operations/replace-extracted-directory";
import { extractFlowFiles } from "./operations/extract-flow-files";
import { extractFlowFilesToDirectory } from "./operations/extract-flow-files-to-directory";
import { createFlow } from "./operations/create-flow";
import { inspectFlow } from "./operations/inspect-flow";
import { updateFlow } from "./operations/update-flow";
import { updateFlowDetails } from "./operations/update-flow-details";
import { extractExistingFlow } from "./operations/extract-existing-flow";
import { getFlowArchive } from "./operations/get-flow-archive";
import { getFlowEntrypoint } from "./operations/get-flow-entrypoint";

export class ArchifyFiles {
  readonly database: DatabaseService;
  readonly zipService: ZipService;
  readonly expensiveOperationGate: ExpensiveOperationGate;
  readonly searchIndex: SearchIndexService;
  readonly versionService: VersionService;
  readonly auditService: AuditService;
  readonly storage: WikiStorage;
  readonly workspace: WorkspaceSnapshot;
  readonly folders: FolderDomain;

  constructor(context: WikiContext, folders: FolderDomain) {
    this.database = context.database;
    this.zipService = context.zipService;
    this.expensiveOperationGate = context.expensiveOperationGate;
    this.searchIndex = context.searchIndex;
    this.versionService = context.versionService;
    this.auditService = context.auditService;
    this.storage = context.storage;
    this.workspace = context.workspace;
    this.folders = folders;
  }

  replaceExtractedDirectory = replaceExtractedDirectory;
  extractFlowFiles = extractFlowFiles;
  extractFlowFilesToDirectory = extractFlowFilesToDirectory;
  createFlow = createFlow;
  inspectFlow = inspectFlow;
  updateFlow = updateFlow;
  updateFlowDetails = updateFlowDetails;
  extractExistingFlow = extractExistingFlow;
  getFlowArchive = getFlowArchive;
  getFlowEntrypoint = getFlowEntrypoint;
}
