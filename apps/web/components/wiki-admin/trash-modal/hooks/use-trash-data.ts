import { useEffect, useEffectEvent, useMemo } from "react";

import { isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import { useWikiTrashQuery } from "@/lib/wiki-queries";
import type { WikiTrashData } from "@/lib/wiki-types";
import { buildTrashCategoryMap, buildTrashRows, buildTrashTree } from "../lib/trash-helpers";

/** Loads the Trash from the API and derives its rows, folder tree and folder lookup. */
export function useTrashData(onUnauthorized: (message: string) => void) {
  const trashQuery = useWikiTrashQuery();
  const data = trashQuery.data ?? null;

  const reportError = useEffectEvent((error: Error) => {
    if (isUnauthorizedError(error)) {
      onUnauthorized("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
    } else {
      showWikiToast(wikiErrorMessage(error, "Không thể tải Thùng rác."));
    }
  });

  useEffect(() => {
    if (trashQuery.error) {
      reportError(trashQuery.error);
    }
  }, [trashQuery.error]);

  const { refetch } = trashQuery;
  const loadTrash = async (): Promise<WikiTrashData | null> => {
    const result = await refetch();
    return result.isError ? null : result.data ?? null;
  };

  const rows = useMemo(() => buildTrashRows(data), [data]);
  const trashTree = useMemo(() => buildTrashTree(rows), [rows]);
  const trashCategoryMap = useMemo(() => buildTrashCategoryMap(trashTree), [trashTree]);

  return { loading: trashQuery.isFetching, rows, trashTree, trashCategoryMap, loadTrash };
}
