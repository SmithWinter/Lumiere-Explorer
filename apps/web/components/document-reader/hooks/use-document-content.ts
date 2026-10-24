import { useEffect, useState } from "react";

import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import { useDocumentContentQuery } from "@/lib/wiki-queries";
import type { WikiDocument } from "@/lib/wiki-types";

/** Loads the text of a Markdown document and tracks a failed image load. */
export function useDocumentContent(document: WikiDocument | null) {
  const contentQuery = useDocumentContentQuery(document);
  const contentError = contentQuery.error ? wikiErrorMessage(contentQuery.error, "Không thể đọc tệp Markdown.") : null;
  // Remembering which document failed, rather than a flag, resets the image state when another one opens.
  const [failedImageDocumentId, setFailedImageDocumentId] = useState<string | null>(null);

  useEffect(() => {
    if (contentError) {
      showWikiToast(contentError);
    }
  }, [contentError]);

  return {
    markdown: contentQuery.data ?? null,
    contentLoading: contentQuery.isFetching,
    contentError,
    imageError: Boolean(document) && failedImageDocumentId === document?.id,
    setImageError: (failed: boolean) => setFailedImageDocumentId(failed ? document?.id ?? null : null),
  };
}
