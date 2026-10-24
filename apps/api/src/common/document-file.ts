import path from "node:path";

import type { DocumentType } from "./types";

export type DocumentFileDefinition = {
  documentType: DocumentType;
  extension: string;
  mimeType: string;
};

const DOCUMENT_FILE_DEFINITIONS: Record<string, DocumentFileDefinition> = {
  ".pdf": { documentType: "pdf", extension: ".pdf", mimeType: "application/pdf" },
  ".md": { documentType: "markdown", extension: ".md", mimeType: "text/markdown; charset=utf-8" },
  ".markdown": { documentType: "markdown", extension: ".md", mimeType: "text/markdown; charset=utf-8" },
  ".png": { documentType: "image", extension: ".png", mimeType: "image/png" },
  ".jpg": { documentType: "image", extension: ".jpg", mimeType: "image/jpeg" },
  ".jpeg": { documentType: "image", extension: ".jpeg", mimeType: "image/jpeg" },
  ".gif": { documentType: "image", extension: ".gif", mimeType: "image/gif" },
  ".webp": { documentType: "image", extension: ".webp", mimeType: "image/webp" },
};

const DOCUMENT_DEFINITIONS_BY_STORAGE_EXTENSION = new Map(
  Object.values(DOCUMENT_FILE_DEFINITIONS).map((definition) => [definition.extension, definition]),
);

export function documentFileDefinitionForName(fileName: string): DocumentFileDefinition | null {
  return DOCUMENT_FILE_DEFINITIONS[path.extname(fileName).toLocaleLowerCase("en-US")] ?? null;
}

export function documentFileDefinitionForStorageKey(storageKey: string, documentType: DocumentType): DocumentFileDefinition | null {
  const definition = DOCUMENT_DEFINITIONS_BY_STORAGE_EXTENSION.get(path.extname(storageKey).toLocaleLowerCase("en-US"));
  return definition?.documentType === documentType ? definition : null;
}

export function isDocumentStorageKeySafe(storageKey: string, documentType: DocumentType): boolean {
  return path.basename(storageKey) === storageKey
    && !storageKey.includes("\\")
    && !storageKey.includes("..")
    && documentFileDefinitionForStorageKey(storageKey, documentType) !== null;
}

export function hasDocumentFileSignature(buffer: Buffer, definition: DocumentFileDefinition): boolean {
  if (buffer.byteLength === 0) {
    return false;
  }
  if (definition.documentType === "markdown") {
    return true;
  }
  if (definition.documentType === "pdf") {
    return buffer.byteLength >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  switch (definition.mimeType) {
    case "image/png":
      return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/jpeg":
      return buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/gif":
      return buffer.subarray(0, 6).toString("ascii") === "GIF87a" || buffer.subarray(0, 6).toString("ascii") === "GIF89a";
    case "image/webp":
      return buffer.subarray(0, 4).toString("ascii") === "RIFF"
        && buffer.subarray(8, 12).toString("ascii") === "WEBP";
    default:
      return false;
  }
}

export function supportedDocumentExtensions() {
  return [".pdf", ".md", ".markdown", ".png", ".jpg", ".jpeg", ".gif", ".webp"] as const;
}
