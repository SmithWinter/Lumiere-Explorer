import type { WikiContext } from "./wiki-context";
import type { FolderDomain } from "./folder-domain";
import { DocumentFiles } from "./file-documents";

/** The two kinds of File: Markdown, PDF and image documents, and Archify packages. */
export class FileDomain {
  readonly documents: DocumentFiles;

  constructor(context: WikiContext, folders: FolderDomain) {
    this.documents = new DocumentFiles(context, folders);
  }
}
