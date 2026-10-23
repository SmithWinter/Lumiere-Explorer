import { rm } from "node:fs/promises";
import type { BackupService } from "../backup.service";
import { BackupArtifact } from "../backup.shared";

export async function cleanupArtifact(this: BackupService, artifact: BackupArtifact) {
  await rm(artifact.temporaryDirectory, { recursive: true, force: true });
}
