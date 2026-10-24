import { useEffect, useRef, useState } from "react";

import { apiCall } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import type { WikiAuditEntityKind, WikiAuditItem } from "@/lib/wiki-types";
import {
  AUDIT_POLL_INTERVAL_MS,
  auditQuery,
  mergeAuditItems,
  scrollTerminalToLatest,
  sortAuditItems,
} from "../lib/audit-helpers";
import type { AuditPageResponse } from "../types";

/** The audit log as a live stream: first page, 15 s polling, and paging backwards on demand. */
export function useAuditStream(entityKind: WikiAuditEntityKind | undefined, entityId: string | undefined) {
  const [filterKind, setFilterKind] = useState<WikiAuditEntityKind | "">(entityKind ?? "");
  const [action, setAction] = useState("");
  const [items, setItems] = useState<WikiAuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [following, setFollowing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const terminalScrollRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<WikiAuditItem[]>([]);
  const nextOlderPageRef = useRef(2);
  const loadingOlderRef = useRef(false);
  const followTerminalRef = useRef(true);
  const streamKeyRef = useRef("");
  const streamKey = `${entityId ?? ""}|${filterKind}|${action}`;

  // A new filter starts an empty stream. Resetting while rendering, not in the effect below, keeps the
  // previous filter's lines from flashing on screen.
  const [renderedStreamKey, setRenderedStreamKey] = useState(streamKey);
  if (renderedStreamKey !== streamKey) {
    setRenderedStreamKey(streamKey);
    setItems([]);
    setLoading(true);
    setLoadingOlder(false);
    setHasOlder(false);
    setFollowing(true);
    setError(null);
  }

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    let initialSettled = false;

    streamKeyRef.current = streamKey;
    itemsRef.current = [];
    nextOlderPageRef.current = 2;
    loadingOlderRef.current = false;
    followTerminalRef.current = true;

    const applyLatestPage = (result: AuditPageResponse, initial: boolean) => {
      const current = itemsRef.current;
      const currentIds = new Set(current.map((item) => item.id));
      const nextItems = initial ? sortAuditItems(result.items) : mergeAuditItems(current, result.items);
      const receivedNewItem = !initial && result.items.some((item) => !currentIds.has(item.id));
      itemsRef.current = nextItems;
      setItems(nextItems);
      setHasOlder(nextItems.length < result.total);
      setError(null);

      if (initial || (receivedNewItem && followTerminalRef.current)) {
        window.requestAnimationFrame(() => {
          if (!disposed && terminalScrollRef.current) {
            scrollTerminalToLatest(terminalScrollRef.current);
          }
        });
      }
    };

    const loadInitial = async () => {
      try {
        const result = await apiCall("get", "/audit", { query: auditQuery(1, filterKind, entityId, action), init: { signal: controller.signal } });
        if (!controller.signal.aborted) applyLatestPage(result, true);
      } catch (requestError: unknown) {
        if (!controller.signal.aborted) {
          setError(wikiErrorMessage(requestError, "Không thể tải nhật ký thay đổi."));
        }
      } finally {
        initialSettled = true;
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    const pollLatest = async () => {
      if (!initialSettled || controller.signal.aborted) return;
      try {
        const result = await apiCall("get", "/audit", { query: auditQuery(1, filterKind, entityId, action), init: { signal: controller.signal } });
        if (!controller.signal.aborted) applyLatestPage(result, false);
      } catch (requestError: unknown) {
        if (!controller.signal.aborted && itemsRef.current.length === 0) {
          setError(wikiErrorMessage(requestError, "Không thể cập nhật nhật ký thay đổi."));
        }
      }
    };

    void loadInitial();
    const pollTimer = window.setInterval(() => void pollLatest(), AUDIT_POLL_INTERVAL_MS);
    return () => {
      disposed = true;
      controller.abort();
      window.clearInterval(pollTimer);
    };
  }, [action, entityId, filterKind, streamKey]);

  const loadOlder = async () => {
    if (!hasOlder || loadingOlderRef.current) return;
    const requestedStreamKey = streamKeyRef.current;
    const node = terminalScrollRef.current;
    const previousHeight = node?.scrollHeight ?? 0;
    const previousTop = node?.scrollTop ?? 0;
    const pageNumber = nextOlderPageRef.current;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const result = await apiCall("get", "/audit", { query: auditQuery(pageNumber, filterKind, entityId, action) });
      if (streamKeyRef.current !== requestedStreamKey) return;
      const nextItems = mergeAuditItems(itemsRef.current, result.items);
      itemsRef.current = nextItems;
      nextOlderPageRef.current = pageNumber + 1;
      setItems(nextItems);
      setHasOlder(nextItems.length < result.total);
      setError(null);
      window.requestAnimationFrame(() => {
        if (node) {
          node.scrollTop = previousTop + node.scrollHeight - previousHeight;
        }
      });
    } catch (requestError: unknown) {
      setError(wikiErrorMessage(requestError, "Không thể tải thêm nhật ký cũ."));
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  };

  const handleTerminalScroll = () => {
    const node = terminalScrollRef.current;
    if (!node) return;
    const isAtLatest = node.scrollHeight - node.scrollTop - node.clientHeight <= 28;
    followTerminalRef.current = isAtLatest;
    setFollowing((current) => current === isAtLatest ? current : isAtLatest);
  };

  const jumpToLatest = () => {
    followTerminalRef.current = true;
    setFollowing(true);
    window.requestAnimationFrame(() => {
      if (terminalScrollRef.current) scrollTerminalToLatest(terminalScrollRef.current, "smooth");
    });
  };

  return {
    filterKind,
    setFilterKind,
    action,
    setAction,
    items,
    loading,
    loadingOlder,
    hasOlder,
    following,
    error,
    terminalScrollRef,
    loadOlder,
    handleTerminalScroll,
    jumpToLatest,
  };
}
