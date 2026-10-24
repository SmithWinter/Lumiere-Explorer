import { UploadedFlowDto, WikiCategoryDto, WikiDocumentDto } from "../../common/wiki-record.dto";
import { WikiWorkspaceDto } from "./wiki-response.dto";

export class WikiTrashCategoryDto extends WikiCategoryDto {
  locationLabel!: string;
  trashedAt!: string;
}

export class WikiTrashFlowDto extends UploadedFlowDto {
  locationLabel!: string;
  trashedAt!: string;
}

export class WikiTrashDocumentDto extends WikiDocumentDto {
  locationLabel!: string;
  trashedAt!: string;
}

export class WikiTrashDto {
  categories!: WikiTrashCategoryDto[];
  flows!: WikiTrashFlowDto[];
  documents!: WikiTrashDocumentDto[];
}

export class TrashRestoreResultDto {
  kind!: "category" | "flow" | "document";
  id!: string;
  restoredCategoryIds!: string[];
  restoredFlowIds!: string[];
  restoredDocumentIds!: string[];
}

export class RestoreTrashResponseDto extends WikiWorkspaceDto {
  restored!: TrashRestoreResultDto;
}

export class TrashPurgeCountsDto {
  purgedCategoryCount!: number;
  purgedFlowCount!: number;
  purgedDocumentCount!: number;
}

export class TrashPurgeItemResultDto extends TrashPurgeCountsDto {
  kind!: "category" | "flow" | "document";
  id!: string;
}

export class PurgeTrashItemResponseDto extends WikiWorkspaceDto {
  purged!: TrashPurgeItemResultDto;
}

export class EmptyTrashResponseDto extends WikiWorkspaceDto {
  purged!: TrashPurgeCountsDto;
}
