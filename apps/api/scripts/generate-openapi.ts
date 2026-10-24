// Writes packages/contracts/openapi.json from the routes of the built backend (run `pnpm --filter api openapi`).
// It runs against dist/ because the Swagger compiler plugin only runs during `nest build`; the build is what
// turns DTO classes into schemas. It boots the real AppModule, so it points the data directory at a
// throwaway folder and never touches ./storage.
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import type { generateOpenApiDocument as GenerateOpenApiDocument } from "../src/openapi/generate-openapi-document.ts";

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputFile = path.resolve(apiRoot, "../../packages/contracts/openapi.json");

/** Sorts object keys recursively so the file only changes when the API does. Arrays keep their order. */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, entry]) => [key, sortKeys(entry)]),
    );
  }
  return value;
}

async function main() {
  const dataDirectory = await mkdtemp(path.join(tmpdir(), "lumiere-openapi-"));
  try {
    // The configuration is read when the application modules load, so set it before importing them.
    process.env.NODE_ENV = "development";
    process.env.WIKIEXPLORER_DATA_DIR = dataDirectory;
    const { generateOpenApiDocument } = (await import(
      pathToFileURL(path.join(apiRoot, "dist/openapi/generate-openapi-document.js")).href
    )) as { generateOpenApiDocument: typeof GenerateOpenApiDocument };

    const document = await generateOpenApiDocument();
    await mkdir(path.dirname(outputFile), { recursive: true });
    await writeFile(outputFile, `${JSON.stringify(sortKeys(document), null, 2)}\n`);
    console.log(`Wrote ${path.relative(process.cwd(), outputFile)}`);
  } finally {
    await rm(dataDirectory, { recursive: true, force: true });
  }
}

main().then(
  // Exit explicitly: some services keep timers alive that would otherwise hold the process open.
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
