import { UploadedFlowDto, WikiCategoryDto, WikiDocumentDto, WikiUserDto } from "../../common/wiki-record.dto";

/** The workspace as the signed-in user sees it; also the base of every mutation that returns the refreshed workspace. */
export class WikiWorkspaceDto {
  user!: WikiUserDto;
  categories!: WikiCategoryDto[];
  flows!: UploadedFlowDto[];
  documents!: WikiDocumentDto[];
}

export class WikiCategoryResponseDto {
  category!: WikiCategoryDto;
}

export class WikiFlowResponseDto {
  flow!: UploadedFlowDto;
}

export class WikiDocumentResponseDto {
  document!: WikiDocumentDto;
}

export class DeleteCategoryResponseDto extends WikiWorkspaceDto {
  deletedCategoryId!: string;
  trashedCategoryIds!: string[];
  trashedFlowIds!: string[];
  trashedDocumentIds!: string[];
}

export class DeleteFlowResponseDto extends WikiWorkspaceDto {
  deletedFlowId!: string;
  trashedFlowId!: string;
}

export class DeleteDocumentResponseDto extends WikiWorkspaceDto {
  deletedDocumentId!: string;
  trashedDocumentId!: string;
}

export class PasteSummaryDto {
  mode!: "copy" | "cut";
  categoryCount!: number;
  flowCount!: number;
}

export class PasteItemsResponseDto extends WikiWorkspaceDto {
  paste!: PasteSummaryDto;
}

export class FlowUploadInspectionDto {
  originalFileName!: string;
  sizeBytes!: number;
  fileCount!: number;
  uncompressedBytes!: number;
  extractedBytes!: number;
  entrypointFile!: string | null;
  archifyTitle!: string;
  schemaVersion!: number;
  /** Null when the entry page is too large to embed in the preview; see previewTooLarge. */
  previewHtml!: string | null;
  previewTooLarge?: boolean;
}

export class FlowInspectionResponseDto {
  inspection!: FlowUploadInspectionDto;
}
