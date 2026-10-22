import path from "node:path";

export function wikiDataDirectory() {
  const applicationRoot = path.resolve(__dirname, "../../..");
  const configuredPath = process.env.WIKIEXPLORER_DATA_DIR?.trim() || "storage";
  return path.resolve(applicationRoot, configuredPath);
}
