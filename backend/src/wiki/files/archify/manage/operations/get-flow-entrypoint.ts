import { BadRequestException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { flows } from "../../../../../database/schema";
import { FlowRow, mapFlow, addEmbedZoomControls } from "../../../../shared/wiki-records";
import type { ArchifyFiles } from "../archify-files";

export async function getFlowEntrypoint(this: ArchifyFiles, flowId: string, options: { showZoomControls?: boolean } = {}) {
  const row = this.database.orm
    .select()
    .from(flows)
    .where(and(eq(flows.id, flowId), isNull(flows.trashedAt)))
    .get() as FlowRow | undefined;
  if (!row) {
    throw new NotFoundException("Không tìm thấy File Archify.");
  }

  const flow = mapFlow(row);
  if (flow.extractionStatus !== "ready" || !flow.entrypointFile) {
    throw new BadRequestException("File Archify chưa sẵn sàng để xem. Hãy kiểm tra và giải nén trước.");
  }

  const extractedDirectory = this.storage.extractedDirectory(flow.id);
  const entrypoint = path.posix.normalize(flow.entrypointFile.replaceAll("\\", "/"));
  if (entrypoint.startsWith("/") || entrypoint === ".." || entrypoint.startsWith("../")) {
    throw new BadRequestException("Đường dẫn HTML của File Archify không hợp lệ.");
  }

  const entrypointPath = path.resolve(extractedDirectory, ...entrypoint.split("/"));
  if (!entrypointPath.startsWith(`${path.resolve(extractedDirectory)}${path.sep}`)) {
    throw new BadRequestException("Đường dẫn HTML của File Archify không hợp lệ.");
  }

  try {
    const html = await readFile(entrypointPath);
    return { flow, html: options.showZoomControls ? addEmbedZoomControls(html) : html };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new NotFoundException("Không tìm thấy tệp HTML của File Archify.");
    }
    throw error;
  }
}
