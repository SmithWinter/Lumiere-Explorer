import { and } from "drizzle-orm";
import { hasDocumentFileSignature } from "../../../common/document-file";
import { MAX_WIKI_UPLOAD_BYTES } from "../../uploads/upload-limits";

export const MAX_DOCUMENT_UPLOAD_BYTES = MAX_WIKI_UPLOAD_BYTES;

// Long enough for every PDF and image signature checked by hasDocumentFileSignature.
export const DOCUMENT_SIGNATURE_BYTES = 16;
