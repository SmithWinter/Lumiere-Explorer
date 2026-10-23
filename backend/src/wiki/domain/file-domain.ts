import type { WikiContext } from "./wiki-context";
import type { FolderDomain } from "./folder-domain";
import { DocumentFiles } from "./file-documents";
import { ArchifyFiles } from "./file-archify";
import { ArchifyLifecycle } from "./file-archify-lifecycle";

/**
 * The two kinds of File: Markdown, PDF and image documents, and Archify packages.
 * Archify lifecycle (delete, purge, restore a version) is kept apart from create and
 * update so each class stays small; it reuses the extraction helpers of `archify`.
 */
export class FileDomain {
  readonly documents: DocumentFiles;
  readonly archify: ArchifyFiles;
  readonly archifyLifecycle: ArchifyLifecycle;

  constructor(context: WikiContext, folders: FolderDomain) {
    this.documents = new DocumentFiles(context, folders);
    this.archify = new ArchifyFiles(context, folders);
    this.archifyLifecycle = new ArchifyLifecycle(context, this.archify);
  }
}
