import { Injectable } from "@nestjs/common";
import { inspect } from "./operations/inspect";
import { preview } from "./operations/preview";
import { extract } from "./operations/extract";
import { withArchive } from "./operations/with-archive";
import { inspectArchive } from "./operations/inspect-archive";
import { validateContainer } from "./operations/validate-container";
import { isZipArchive } from "./operations/is-zip-archive";
import { findEndOfCentralDirectory } from "./operations/find-end-of-central-directory";
import { readRange } from "./operations/read-range";
import { normalizeEntryName } from "./operations/normalize-entry-name";
import { isSymlink } from "./operations/is-symlink";
import { findEntrypoint } from "./operations/find-entrypoint";
import { isCandidateEntry } from "./operations/is-candidate-entry";
import { isHtmlEntry } from "./operations/is-html-entry";
import { candidateCaptureBytes } from "./operations/candidate-capture-bytes";
import { validateArchify } from "./operations/validate-archify";
import { isArchifyHtml } from "./operations/is-archify-html";
import { isRecord } from "./operations/is-record";
import { locateEntryData } from "./operations/locate-entry-data";
import { streamEntry } from "./operations/stream-entry";
import { isZlibError } from "./operations/is-zlib-error";

export * from "./zip.shared";

/**
 * Validates and unpacks Archify ZIP archives straight from disk. Only the end of
 * central directory record and the central directory are read into memory; each
 * entry is inflated as a stream with its size and CRC checked on the fly, so
 * memory use no longer scales with the archive size.
 */
@Injectable()
export class ZipService {
  inspect = inspect;
  preview = preview;
  extract = extract;
  withArchive = withArchive;
  inspectArchive = inspectArchive;
  validateContainer = validateContainer;
  isZipArchive = isZipArchive;
  findEndOfCentralDirectory = findEndOfCentralDirectory;
  readRange = readRange;
  normalizeEntryName = normalizeEntryName;
  isSymlink = isSymlink;
  findEntrypoint = findEntrypoint;
  isCandidateEntry = isCandidateEntry;
  isHtmlEntry = isHtmlEntry;
  candidateCaptureBytes = candidateCaptureBytes;
  validateArchify = validateArchify;
  isArchifyHtml = isArchifyHtml;
  isRecord = isRecord;
  locateEntryData = locateEntryData;
  streamEntry = streamEntry;
  isZlibError = isZlibError;
}
