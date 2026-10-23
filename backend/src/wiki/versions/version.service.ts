import { Injectable } from "@nestjs/common";
import { DatabaseService } from "../../database/database.service";
import { recordFlowVersion } from "./operations/record-flow-version";
import { recordDocumentVersion } from "./operations/record-document-version";
import { list } from "./operations/list";
import { readPayload } from "./operations/read-payload";
import { discard } from "./operations/discard";
import { payloadPath } from "./operations/payload-path";
import { copyPayload } from "./operations/copy-payload";
import { insert } from "./operations/insert";
import { removePayload } from "./operations/remove-payload";

export * from "./version.shared";

@Injectable()
export class VersionService {
  constructor(readonly database: DatabaseService) {}

  recordFlowVersion = recordFlowVersion;
  recordDocumentVersion = recordDocumentVersion;
  list = list;
  readPayload = readPayload;
  discard = discard;
  payloadPath = payloadPath;
  copyPayload = copyPayload;
  insert = insert;
  removePayload = removePayload;
}
