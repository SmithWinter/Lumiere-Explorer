
import {
  type UnifiedUploadDetails,
  type UnifiedUploadResult,
} from "@/components/wiki-admin/file-upload-command-modal";
import { showWikiToast } from "@/lib/wiki-notifications";
import type { UploadedFlow, WikiDocument } from "@/lib/wiki-types";
import { classifyWikiUpload } from "@/lib/wiki-validation";
import type { UploadFlowDetails } from "../types";

/** Routes an uploaded file to the Archify or document upload by its type. */
export function useFileUploadActions(uploads: {
  handleSubmitFlow: (details: UploadFlowDetails, overwrite?: boolean) => Promise<UploadedFlow | null>;
  handleUploadDocument: (details: UnifiedUploadDetails, overwrite?: boolean) => Promise<WikiDocument | null>;
}) {
  const { handleSubmitFlow, handleUploadDocument } = uploads;
  const handleSubmitUploadedFile = async (details: UnifiedUploadDetails, overwrite = false): Promise<UnifiedUploadResult | null> => {
    const kind = classifyWikiUpload(details.file);
    if (kind === "archify") {
      const flow = await handleSubmitFlow({
        title: details.title,
        categoryId: details.categoryId,
        file: details.file,
        uploadId: details.uploadId,
      }, overwrite);
      return flow ? { kind: "flow", item: flow } : null;
    }
    if (kind === "document") {
      const document = await handleUploadDocument({
        title: details.title,
        categoryId: details.categoryId,
        file: details.file,
        uploadId: details.uploadId,
      }, overwrite);
      return document ? { kind: "document", item: document } : null;
    }
    showWikiToast("Chỉ nhận tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP.", "warning");
    return null;
  };

  return { handleSubmitUploadedFile };
}
