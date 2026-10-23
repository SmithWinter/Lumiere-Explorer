import { Injectable, OnModuleInit } from "@nestjs/common";
import { DatabaseService } from "../../database/database.service";
import { onModuleInit } from "./operations/on-module-init";
import { rebuildIndex } from "./operations/rebuild-index";
import { indexFlow } from "./operations/index-flow";
import { indexDocument } from "./operations/index-document";
import { indexCategory } from "./operations/index-category";
import { remove } from "./operations/remove";
import { search } from "./operations/search";
import { buildFlowRow } from "./operations/build-flow-row";
import { buildDocumentRow } from "./operations/build-document-row";
import { writeRow } from "./operations/write-row";
import { searchId } from "./operations/search-id";

export * from "./search-index.shared";

@Injectable()
export class SearchIndexService implements OnModuleInit {
  constructor(readonly database: DatabaseService) {}

  onModuleInit = onModuleInit;
  rebuildIndex = rebuildIndex;
  indexFlow = indexFlow;
  indexDocument = indexDocument;
  indexCategory = indexCategory;
  remove = remove;
  search = search;
  buildFlowRow = buildFlowRow;
  buildDocumentRow = buildDocumentRow;
  writeRow = writeRow;
  searchId = searchId;
}
