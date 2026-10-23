import { useEffect, useMemo, useState } from "react";

import { apiRequest, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { showWikiToast } from "@/lib/wiki-notifications";
import type { WikiTrashData } from "@/lib/wiki-types";
import { buildTrashCategoryMap } from "../lib/build-trash-category-map";
import { buildTrashRows } from "../lib/build-trash-rows";
import { buildTrashTree } from "../lib/build-trash-tree";

/** Loads the Trash from the API and derives its rows, folder tree and folder lookup. */
export function useTrashData(onUnauthorized: (message: string) => void) {
  const [data, setData] = useState<WikiTrashData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadTrash = async (): Promise<WikiTrashData | null> => {
    setLoading(true);
    try {
      const nextData = await apiRequest<WikiTrashData>("/wiki/trash");
      setData(nextData);
      return nextData;
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onUnauthorized("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể tải Thùng rác."));
      }
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTrash();
  }, []);

  const rows = useMemo(() => buildTrashRows(data), [data]);
  const trashTree = useMemo(() => buildTrashTree(rows), [rows]);
  const trashCategoryMap = useMemo(() => buildTrashCategoryMap(trashTree), [trashTree]);

  return { loading, rows, trashTree, trashCategoryMap, loadTrash };
}
