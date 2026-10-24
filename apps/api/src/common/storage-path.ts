import path from "node:path";

import { appConfig } from "../config/app-config";

// Compiled output sits at <repo>/apps/api/dist/common, so four levels up is the repository root.
// Anchoring here (instead of process.cwd()) keeps ./.env and ./storage working however the API is started.
export function repositoryRoot() {
  return path.resolve(__dirname, "../../../..");
}

export function wikiDataDirectory() {
  const configuredPath = appConfig().dataDir;
  return path.resolve(repositoryRoot(), configuredPath);
}
