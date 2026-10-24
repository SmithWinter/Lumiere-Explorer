import { useEffect, useState } from "react";

import { apiText, apiRoutePath, type ApiRoute } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import type { WikiDocument } from "@/lib/wiki-types";

/** Loads the text of a Markdown document and tracks a failed image load. */
export function useDocumentContent(document: WikiDocument | null) {
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [document?.id]);

  useEffect(() => {
    if (!document || document.documentType !== "markdown") {
      setMarkdown(null);
      setContentError(null);
      setContentLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setContentLoading(true);
    setContentError(null);
    void apiText(
      apiRoutePath("/wiki/documents/{id}/content" satisfies ApiRoute<"get">, { id: document.id }),
      { signal: controller.signal },
    )
      .then(setMarkdown)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          const message = wikiErrorMessage(error, "Không thể đọc tệp Markdown.");
          setContentError(message);
          showWikiToast(message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setContentLoading(false);
        }
      });
    return () => controller.abort();
  }, [document]);

  return { markdown, contentLoading, contentError, imageError, setImageError };
}
