import { migration as baseTables } from "./001-base-tables";
import { migration as flowCategoryOptional } from "./002-flow-category-optional";
import { migration as flowExtractionColumns } from "./003-flow-extraction-columns";
import { migration as trashColumns } from "./004-trash-columns";
import { migration as userAccessColumns } from "./005-user-access-columns";
import { migration as userProfileColumns } from "./006-user-profile-columns";
import { migration as userDeletionColumn } from "./007-user-deletion-column";
import { migration as knowledgeTables } from "./008-knowledge-tables";
import { migration as removeDescriptionFields } from "./009-remove-description-fields";
import { migration as documentImageType } from "./010-document-image-type";
import { migration as searchContentKey } from "./011-search-content-key";
import type { Migration } from "./migration";

/** Every schema change, oldest first. Add a new change as the next numbered file and list it here. */
export const MIGRATIONS: readonly Migration[] = [
  baseTables,
  flowCategoryOptional,
  flowExtractionColumns,
  trashColumns,
  userAccessColumns,
  userProfileColumns,
  userDeletionColumn,
  knowledgeTables,
  removeDescriptionFields,
  documentImageType,
  searchContentKey,
];
