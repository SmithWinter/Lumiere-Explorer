import { apiUrl } from "@/lib/wiki-api";
import type { UploadedFlow } from "@/lib/wiki-types";

export const downloadFlow = (flow: UploadedFlow) => {
  const link = document.createElement("a");
  link.href = apiUrl(`/wiki/flows/${encodeURIComponent(flow.id)}/download`);
  link.download = flow.originalFileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
};
