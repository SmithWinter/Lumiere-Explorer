import { rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type { ArchifyFiles } from "../archify-files";

export async function replaceExtractedDirectory(this: ArchifyFiles, tempDirectory: string, targetDirectory: string) {
  const backupDirectory = `${targetDirectory}.previous-${randomUUID()}`;
  let movedExistingDirectory = false;

  try {
    try {
      await rename(targetDirectory, backupDirectory);
      movedExistingDirectory = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }

    await rename(tempDirectory, targetDirectory);
    if (movedExistingDirectory) {
      await rm(backupDirectory, { recursive: true, force: true });
    }
  } catch (error) {
    await rm(tempDirectory, { recursive: true, force: true });
    if (movedExistingDirectory) {
      await rm(targetDirectory, { recursive: true, force: true });
      await rename(backupDirectory, targetDirectory).catch(() => undefined);
    }
    throw error;
  }
}
