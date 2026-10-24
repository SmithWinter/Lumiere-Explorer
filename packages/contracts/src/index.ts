import type { components } from "./api";

export type { components, operations, paths } from "./api";

type Schemas = components["schemas"];

// Friendly names for the response shapes. They are aliases of the generated schemas, so they change only
// when the backend DTOs change (regenerate with `pnpm contracts`).

export type ErrorResponse = Schemas["ErrorResponseDto"];

export type WikiUser = Schemas["WikiUserDto"];
export type WikiManagedUser = Schemas["WikiManagedUserDto"];
export type WikiCategory = Schemas["WikiCategoryDto"];
export type UploadedFlow = Schemas["UploadedFlowDto"];
export type WikiDocument = Schemas["WikiDocumentDto"];
export type FlowExtractionStatus = UploadedFlow["extractionStatus"];
export type WikiDocumentType = WikiDocument["documentType"];

export type WikiApiData = Schemas["WikiWorkspaceDto"];

export type WikiTrashCategory = Schemas["WikiTrashCategoryDto"];
export type WikiTrashFlow = Schemas["WikiTrashFlowDto"];
export type WikiTrashDocument = Schemas["WikiTrashDocumentDto"];
export type WikiTrashData = Schemas["WikiTrashDto"];

export type WikiAuditItem = Schemas["AuditItemDto"];
export type WikiAuditEntityKind = WikiAuditItem["entityKind"];
export type WikiAuditList = Schemas["AuditListResponseDto"];

export type WikiSearchResponse = Schemas["SearchResponseDto"];
export type WikiSearchItem = Schemas["SearchResultItemDto"];

export type FlowUploadInspection = Schemas["FlowUploadInspectionDto"];

export type BackupInspectResponse = Schemas["BackupInspectResponseDto"];
export type BackupPrepareResponse = Schemas["BackupPrepareResponseDto"];
export type BackupRestoreSummary = Schemas["BackupRestoreSummaryDto"];

export type FolderUploadProgress = Schemas["FolderUploadProgressDto"];
export type FolderUploadProgressItem = Schemas["FolderUploadProgressItemDto"];
export type FolderUploadItemStatus = FolderUploadProgressItem["status"];
export type FolderUploadJobStatus = FolderUploadProgress["status"];

export type UploadSession = Schemas["UploadSessionDto"];
export type OtpRequestResponse = Schemas["OtpRequestResponseDto"];
export type ReadinessResponse = Schemas["ReadinessResponseDto"];
