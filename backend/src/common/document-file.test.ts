import assert from "node:assert/strict";
import { test } from "node:test";

import {
  documentFileDefinitionForName,
  documentFileDefinitionForStorageKey,
  hasDocumentFileSignature,
  isDocumentStorageKeySafe,
  supportedDocumentExtensions,
} from "./document-file";

test("maps the supported document extensions to stable typed MIME contracts", () => {
  assert.deepEqual(documentFileDefinitionForName("guide.PDF"), {
    documentType: "pdf",
    extension: ".pdf",
    mimeType: "application/pdf",
  });
  assert.deepEqual(documentFileDefinitionForName("notes.markdown"), {
    documentType: "markdown",
    extension: ".md",
    mimeType: "text/markdown; charset=utf-8",
  });
  assert.deepEqual(documentFileDefinitionForName("photo.JPEG"), {
    documentType: "image",
    extension: ".jpeg",
    mimeType: "image/jpeg",
  });
  assert.equal(documentFileDefinitionForName("vector.svg"), null);
  assert.deepEqual(supportedDocumentExtensions(), [".pdf", ".md", ".markdown", ".png", ".jpg", ".jpeg", ".gif", ".webp"]);
});

test("accepts only the matching PDF and raster signatures", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
  const gif = Buffer.from("GIF89a");
  const webp = Buffer.from("RIFF0000WEBP", "ascii");
  const pdf = Buffer.from("%PDF-1.7\n", "ascii");

  assert.ok(hasDocumentFileSignature(png, documentFileDefinitionForName("image.png")!));
  assert.ok(hasDocumentFileSignature(jpeg, documentFileDefinitionForName("image.jpg")!));
  assert.ok(hasDocumentFileSignature(gif, documentFileDefinitionForName("image.gif")!));
  assert.ok(hasDocumentFileSignature(webp, documentFileDefinitionForName("image.webp")!));
  assert.ok(hasDocumentFileSignature(pdf, documentFileDefinitionForName("guide.pdf")!));
  assert.equal(hasDocumentFileSignature(Buffer.from("<svg></svg>"), documentFileDefinitionForName("image.svg") ?? documentFileDefinitionForName("image.png")!), false);
  assert.equal(hasDocumentFileSignature(jpeg, documentFileDefinitionForName("image.png")!), false);
  assert.equal(hasDocumentFileSignature(Buffer.alloc(0), documentFileDefinitionForName("image.png")!), false);
});

test("ties storage extensions to the declared document type and rejects traversal", () => {
  assert.equal(documentFileDefinitionForStorageKey("document-1.png", "image")?.mimeType, "image/png");
  assert.equal(documentFileDefinitionForStorageKey("document-1.png", "pdf"), null);
  assert.equal(isDocumentStorageKeySafe("document-1.webp", "image"), true);
  assert.equal(isDocumentStorageKeySafe("document-1.svg", "image"), false);
  assert.equal(isDocumentStorageKeySafe("../document-1.png", "image"), false);
  assert.equal(isDocumentStorageKeySafe("document-1\\image.png", "image"), false);
});
