"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Blueprint,
  BookOpenText,
  FolderOpen,
  UserCircle,
  WarningCircle,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { apiRequest, apiUrl, isUnauthorizedError } from "@/lib/wiki-api";
import { wikiErrorMessage } from "@/lib/wiki-errors";
import { categoryIsWithinSelection, categoryLabel, LUMIERE_ROOT_CATEGORY_LABEL } from "@/lib/wiki-formatters";
import { dismissWikiToasts, showWikiToast, type WikiToastTone } from "@/lib/wiki-notifications";
import {
  clearWikiQueryCache,
  invalidateWikiSearchCache,
  invalidateWikiWorkspaceCache,
  useWikiSearchQuery,
  useWikiWorkspaceQuery,
  wikiQueryKeys,
} from "@/lib/wiki-queries";
import { mapWikiSearchResults, normalizeWikiSearchQuery, type WikiSearchApiItem } from "@/lib/wiki-search";
import type { WikiFolderDropManifest } from "@/lib/wiki-folder-drop";
import { createWikiFilesDropManifest } from "@/lib/wiki-folder-drop";
import type { FolderUploadProgress } from "@/lib/wiki-folder-upload";
import { emailValidationMessage, normalizeEmailInput } from "@/lib/wiki-validation";
import { getCategoryDeleteImpact, type WikiCategoryDeleteImpact } from "@/lib/wiki-category-delete-impact";
import type {
  UploadedFlow,
  WikiApiData,
  WikiCategory,
  WikiClipboardState,
  WikiDocument,
  WikiReaderTarget,
  WikiSelectionItem,
  WikiTrashData,
  WikiUser,
} from "@/lib/wiki-types";
import { useWikiWorkspaceStore } from "@/lib/wiki-workspace-store";
import { AdminCommandCenter, type WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";
import { DocumentReader } from "@/components/document-reader";
import { WikiProfilePage } from "@/components/wiki-profile-page";
import { MacDesktopShell, type MacDesktopCommand } from "@/components/wiki-mac-desktop";
import { AuthCard } from "@/components/wiki-workspace/auth-card";
import { WikiFlowDirectory } from "@/components/wiki-workspace/flow-directory";
import { WikiTotpTool } from "@/components/wiki-totp-tool";
import { UploadedFlowReader } from "@/components/uploaded-flow-reader";
import { WikiConfirmModal, type WikiConfirmRequest } from "@/components/wiki-confirm-modal";
import {
  WikiBrandLoader,
} from "@/components/wiki-brand-loader";

type AuthStatus = "loading" | "ready";

type OtpResponse = {
  expiresInSeconds: number;
  resendAvailableInSeconds: number;
  devCode?: string;
};

type PastePreviewEntry = {
  kind: "category" | "flow";
  id: string;
  label: string;
  locationLabel: string;
  depth: number;
};

const CUT_PASTE_CYCLE_MESSAGE = "Không thể dán thư mục vào chính nó hoặc thư mục con.";
const CUT_PASTE_SAME_FOLDER_MESSAGE = "Không thể dán mục vào cùng thư mục hiện tại.";

function getPasteBlockedReason(
  data: WikiApiData,
  clipboard: WikiClipboardState,
  destinationCategoryId: string | null,
) {
  if (clipboard.mode !== "cut") {
    return null;
  }

  const selectedCategoryIds = clipboard.items
    .filter((item) => item.kind === "category")
    .map((item) => item.id);
  if (destinationCategoryId && selectedCategoryIds.some((categoryId) =>
    categoryIsWithinSelection(data.categories, destinationCategoryId, categoryId),
  )) {
    return CUT_PASTE_CYCLE_MESSAGE;
  }

  const isSameFolderCategory = data.categories.some((category) =>
    selectedCategoryIds.includes(category.id) && category.parentId === destinationCategoryId,
  );
  const selectedFlowIds = new Set(
    clipboard.items.filter((item) => item.kind === "flow").map((item) => item.id),
  );
  const isSameFolderFlow = data.flows.some((flow) =>
    selectedFlowIds.has(flow.id) && flow.categoryId === destinationCategoryId,
  );
  return isSameFolderCategory || isSameFolderFlow ? CUT_PASTE_SAME_FOLDER_MESSAGE : null;
}

function getPastePreviewEntries(data: WikiApiData, clipboard: WikiClipboardState): PastePreviewEntry[] {
  const categoryById = new Map(data.categories.map((category) => [category.id, category]));
  const selectedCategoryIds = new Set(
    clipboard.items.filter((item) => item.kind === "category").map((item) => item.id),
  );
  const selectedFlowIds = new Set(
    clipboard.items.filter((item) => item.kind === "flow").map((item) => item.id),
  );

  const isInsideSelectedCategory = (categoryId: string): boolean => {
    const visited = new Set<string>();
    let current = categoryById.get(categoryId);
    while (current && !visited.has(current.id)) {
      if (selectedCategoryIds.has(current.id)) {
        return true;
      }
      visited.add(current.id);
      current = current.parentId ? categoryById.get(current.parentId) : undefined;
    }
    return false;
  };

  const affectedCategoryIds = new Set(
    data.categories
      .filter((category) => selectedCategoryIds.has(category.id) || isInsideSelectedCategory(category.id))
      .map((category) => category.id),
  );
  const affectedFlowIds = new Set(
    data.flows
      .filter((flow) => selectedFlowIds.has(flow.id) || (flow.categoryId && affectedCategoryIds.has(flow.categoryId)))
      .map((flow) => flow.id),
  );
  const childrenByParent = new Map<string | null, WikiCategory[]>();
  const flowsByCategory = new Map<string | null, typeof data.flows>();

  for (const category of data.categories) {
    const children = childrenByParent.get(category.parentId) ?? [];
    children.push(category);
    childrenByParent.set(category.parentId, children);
  }
  for (const flow of data.flows) {
    const flows = flowsByCategory.get(flow.categoryId) ?? [];
    flows.push(flow);
    flowsByCategory.set(flow.categoryId, flows);
  }

  const entries: PastePreviewEntry[] = [];
  const listedFlowIds = new Set<string>();
  const visitCategory = (category: WikiCategory, depth: number) => {
    if (!affectedCategoryIds.has(category.id)) {
      return;
    }

    entries.push({
      kind: "category",
      id: category.id,
      label: category.label,
      locationLabel: categoryLabel(data.categories, category.id),
      depth,
    });

    for (const flow of flowsByCategory.get(category.id) ?? []) {
      if (!affectedFlowIds.has(flow.id)) {
        continue;
      }
      listedFlowIds.add(flow.id);
      entries.push({
        kind: "flow",
        id: flow.id,
        label: flow.title,
        locationLabel: categoryLabel(data.categories, flow.categoryId),
        depth: depth + 1,
      });
    }

    for (const child of childrenByParent.get(category.id) ?? []) {
      visitCategory(child, depth + 1);
    }
  };

  for (const category of data.categories) {
    if (affectedCategoryIds.has(category.id) && (!category.parentId || !affectedCategoryIds.has(category.parentId))) {
      visitCategory(category, 0);
    }
  }

  for (const flow of data.flows) {
    if (affectedFlowIds.has(flow.id) && !listedFlowIds.has(flow.id)) {
      entries.push({
        kind: "flow",
        id: flow.id,
        label: flow.title,
        locationLabel: categoryLabel(data.categories, flow.categoryId),
        depth: 0,
      });
    }
  }

  return entries;
}

type PasteConfirmationDetailsProps = {
  destinationLabel: string;
  entries: PastePreviewEntry[];
  categoryCount: number;
  flowCount: number;
};

function PasteConfirmationDetails({
  destinationLabel,
  entries,
  categoryCount,
  flowCount,
}: PasteConfirmationDetailsProps) {
  return (
    <div className="wiki-paste-confirm-details">
      <div className="wiki-paste-confirm-destination">
        <span>Đích đến</span>
        <strong>{destinationLabel}</strong>
      </div>
      <div className="wiki-paste-confirm-list-heading">
        <strong>Danh sách item bị ảnh hưởng</strong>
        <span>{categoryCount} thư mục · {flowCount} tệp</span>
      </div>
      <ul className="wiki-paste-confirm-list" aria-label="Danh sách item bị ảnh hưởng">
        {entries.map((entry) => (
          <li
            className="wiki-paste-confirm-list-item"
            key={`${entry.kind}:${entry.id}`}
            style={{ paddingLeft: `${10 + entry.depth * 20}px` }}
          >
            {entry.kind === "category" ? (
              <FolderOpen size={19} weight="duotone" aria-hidden="true" />
            ) : (
              <Blueprint size={19} weight="duotone" aria-hidden="true" />
            )}
            <span>
              <strong>{entry.label}</strong>
              <small>{entry.kind === "category" ? "Thư mục" : `Tệp · ${entry.locationLabel}`}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type CategoryDeleteConfirmationDetailsProps = {
  categories: WikiCategory[];
  impact: WikiCategoryDeleteImpact;
  directlyDeletedFlows?: UploadedFlow[];
  directlyDeletedDocuments?: WikiDocument[];
};

function CategoryDeleteConfirmationDetails({
  categories,
  impact,
  directlyDeletedFlows = [],
  directlyDeletedDocuments = [],
}: CategoryDeleteConfirmationDetailsProps) {
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const selectedCategoryIds = new Set(impact.categories.map((category) => category.id));
  const affectedCategories = [...impact.categories, ...impact.descendantCategories];
  const categoryDepth = (category: WikiCategory) => {
    let depth = 0;
    const visited = new Set<string>();
    let current = category;
    while (current.parentId && !selectedCategoryIds.has(current.parentId) && !visited.has(current.id)) {
      visited.add(current.id);
      const parent = categoryById.get(current.parentId);
      if (!parent) {
        break;
      }
      depth += 1;
      current = parent;
    }
    return depth;
  };
  const orderedCategories = [...affectedCategories].sort((left, right) => {
    const depthDifference = categoryDepth(left) - categoryDepth(right);
    return depthDifference || left.label.localeCompare(right.label, "vi", { sensitivity: "base" });
  });
  const affectedFileCount = impact.flows.length + impact.documents.length + directlyDeletedFlows.length + directlyDeletedDocuments.length;
  const totalAffectedCount = affectedCategories.length + affectedFileCount;

  return (
    <div className="wiki-category-delete-confirm-details">
      <div className="wiki-audit-terminal wiki-backup-terminal wiki-category-delete-terminal" aria-label="Danh sách mục sẽ vào Thùng rác">
        <div className="wiki-audit-terminal-bar" aria-hidden="true"><span /><span /><span /><code>trash://confirm</code></div>
        <div className="wiki-backup-terminal-command">
          <span className="wiki-audit-terminal-command-prompt" aria-hidden="true">$</span>
          <code>trash move --scope selection --confirm</code>
          <span className="wiki-audit-terminal-command-status is-paused">ĐANG CHỜ</span>
        </div>
        <div className="wiki-backup-terminal-output wiki-category-delete-terminal-output">
          <div className="wiki-category-delete-warning" role="alert">
            <WarningCircle size={22} weight="duotone" aria-hidden="true" />
            <div>
              <strong>Thư mục sẽ được chuyển vào Thùng rác.</strong>
              <span>Toàn bộ thư mục con và tệp trong cây vẫn giữ nguyên vị trí, có thể khôi phục từ Thùng rác.</span>
            </div>
          </div>
          <div className="wiki-category-delete-terminal-heading">
            <strong>Danh sách mục sẽ vào Thùng rác</strong>
            <span>{totalAffectedCount} mục · {affectedCategories.length} thư mục · {affectedFileCount} tệp</span>
          </div>
          {totalAffectedCount > 0 ? (
            <ul className="wiki-category-delete-terminal-list" aria-label="Các mục bị ảnh hưởng">
              {orderedCategories.map((category) => (
                <li className="wiki-category-delete-terminal-row" key={`category:${category.id}`} style={{ paddingLeft: `${8 + categoryDepth(category) * 20}px` }}>
                  <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
                  <FolderOpen size={18} weight="duotone" aria-hidden="true" />
                  <span>
                    <strong>{category.label}</strong>
                    <small>{categoryDepth(category) === 0 ? "Thư mục được chọn" : "Thư mục con"}</small>
                  </span>
                </li>
              ))}
              {impact.flows.map((flow) => (
                <li className="wiki-category-delete-terminal-row" key={`flow:${flow.id}`} style={{ paddingLeft: `${28 + (flow.categoryId && categoryById.has(flow.categoryId) ? categoryDepth(categoryById.get(flow.categoryId) as WikiCategory) : 0) * 20}px` }}>
                  <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
                  <Blueprint size={18} weight="duotone" aria-hidden="true" />
                  <span>
                    <strong>{flow.title}</strong>
                    <small>Tệp Archify · {flow.originalFileName} · {flow.fileNames.length} tệp bên trong</small>
                  </span>
                </li>
              ))}
              {impact.documents.map((document) => (
                <li className="wiki-category-delete-terminal-row" key={`document:${document.id}`} style={{ paddingLeft: `${28 + (document.categoryId && categoryById.has(document.categoryId) ? categoryDepth(categoryById.get(document.categoryId) as WikiCategory) : 0) * 20}px` }}>
                  <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
                  <BookOpenText size={18} weight="duotone" aria-hidden="true" />
                  <span>
                    <strong>{document.title}</strong>
                    <small>Tệp {document.documentType === "pdf" ? "PDF" : document.documentType === "image" ? "Hình ảnh" : "Markdown"} · {document.originalFileName}</small>
                  </span>
                </li>
              ))}
              {directlyDeletedFlows.map((flow) => (
                <li className="wiki-category-delete-terminal-row" key={`direct-flow:${flow.id}`} style={{ paddingLeft: "8px" }}>
                  <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
                  <Blueprint size={18} weight="duotone" aria-hidden="true" />
                  <span>
                    <strong>{flow.title}</strong>
                    <small>Tệp được chọn trực tiếp · {flow.originalFileName}</small>
                  </span>
                </li>
              ))}
              {directlyDeletedDocuments.map((document) => (
                <li className="wiki-category-delete-terminal-row" key={`direct-document:${document.id}`} style={{ paddingLeft: "8px" }}>
                  <span className="wiki-audit-terminal-prompt" aria-hidden="true">›</span>
                  <BookOpenText size={18} weight="duotone" aria-hidden="true" />
                  <span>
                    <strong>{document.title}</strong>
                    <small>Tệp được chọn trực tiếp · {document.originalFileName}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="wiki-audit-terminal-state">Không có tệp hoặc thư mục con trong cây này.</div>
          )}
        </div>
      </div>
    </div>
  );
}


type WikiWorkspaceProps = {
  mode?: "explorer" | "login" | "profile";
};

export function WikiWorkspace({ mode = "explorer" }: WikiWorkspaceProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<WikiUser | null>(null);
  const workspaceQuery = useWikiWorkspaceQuery(Boolean(session) && mode !== "login");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [resendAvailableAt, setResendAvailableAt] = useState<number | null>(null);
  const [resendSecondsRemaining, setResendSecondsRemaining] = useState(0);
  const [adminCommand, setAdminCommand] = useState<WikiAdminCommandRequest | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [totpOpenKey, setTotpOpenKey] = useState(0);
  const [readerTarget, setReaderTarget] = useState<WikiReaderTarget | null>(null);
  const [hasTrashItems, setHasTrashItems] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<WikiConfirmRequest | null>(null);
  const [directoryMutationBusy, setDirectoryMutationBusy] = useState(false);
  const [searchPage, setSearchPage] = useState(1);
  const [searchItems, setSearchItems] = useState<WikiSearchApiItem[]>([]);
  const data = workspaceQuery.data ?? null;
  const query = useWikiWorkspaceStore((state) => state.query);
  const setQuery = useWikiWorkspaceStore((state) => state.setQuery);
  const selectedCategoryId = useWikiWorkspaceStore((state) => state.selectedCategoryId);
  const navigateToCategory = useWikiWorkspaceStore((state) => state.navigateToCategory);
  const selection = useWikiWorkspaceStore((state) => state.selection);
  const setSelection = useWikiWorkspaceStore((state) => state.setSelection);
  const clearSelection = useWikiWorkspaceStore((state) => state.clearSelection);
  const clipboard = useWikiWorkspaceStore((state) => state.clipboard);
  const copySelection = useWikiWorkspaceStore((state) => state.copySelection);
  const cutSelection = useWikiWorkspaceStore((state) => state.cutSelection);
  const clearClipboard = useWikiWorkspaceStore((state) => state.clearClipboard);
  const resetWorkspaceState = useWikiWorkspaceStore((state) => state.reset);
  const hasClipboardItems = Boolean(clipboard?.items.length);
  const getPasteBlockedReasonForDestination = (destinationCategoryId: string | null) =>
    data && hasClipboardItems && clipboard
      ? getPasteBlockedReason(data, clipboard, destinationCategoryId)
      : null;
  const sessionPollErrorShown = useRef(false);
  const adminDeepLinkHandledRef = useRef(false);

  const startResendCooldown = useCallback((seconds: number) => {
    const safeSeconds = Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : 0;
    if (safeSeconds === 0) {
      setResendAvailableAt(null);
      setResendSecondsRemaining(0);
      return;
    }
    setResendAvailableAt(Date.now() + safeSeconds * 1000);
    setResendSecondsRemaining(safeSeconds);
  }, []);

  useEffect(() => {
    if (resendAvailableAt === null) {
      return undefined;
    }

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((resendAvailableAt - Date.now()) / 1000));
      setResendSecondsRemaining(remaining);
      if (remaining === 0) {
        setResendAvailableAt(null);
      }
    };

    updateRemaining();
    const intervalId = window.setInterval(updateRemaining, 250);
    return () => window.clearInterval(intervalId);
  }, [resendAvailableAt]);

  const returnToLogin = useCallback((message = "", tone: WikiToastTone = "error") => {
    dismissWikiToasts();
    clearWikiQueryCache(queryClient);
    resetWorkspaceState();
    setSession(null);
    setAdminCommand(null);
    setSettingsOpen(false);
    setReaderTarget(null);
    setHasTrashItems(false);
    setConfirmRequest(null);
    setOtpRequested(false);
    setOtp("");
    setResendAvailableAt(null);
    setResendSecondsRemaining(0);
    if (message) {
      showWikiToast(message, tone);
    }
  }, [queryClient, resetWorkspaceState]);

  const readerOpenKey = readerTarget ? `${readerTarget.kind}:${readerTarget.id}` : null;
  const readerContent = readerTarget?.kind === "document"
    ? <DocumentReader documentId={readerTarget.id} embedded />
    : readerTarget?.kind === "flow"
      ? <UploadedFlowReader flowId={readerTarget.id} embedded />
      : null;

  const refreshWorkspace = useCallback(async () => {
    try {
      await queryClient.refetchQueries({ queryKey: wikiQueryKeys.workspace, exact: true, type: "active" });
    } catch (error) {
      if (isUnauthorizedError(error)) {
        returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể cập nhật danh sách tệp."));
      }
    }
  }, [queryClient, returnToLogin]);

  useEffect(() => {
    let cancelled = false;
    const requestController = new AbortController();

    void (async () => {
      try {
        const result = await apiRequest<{ user: WikiUser | null }>("/auth/session", { signal: requestController.signal });
        if (cancelled) {
          return;
        }
        if (result.user) {
          if (!cancelled) {
            setSession(result.user);
          }
        } else {
          setSession(null);
        }
      } catch (error) {
        if (!cancelled) {
          if (isUnauthorizedError(error)) {
            returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
          } else {
            showWikiToast(wikiErrorMessage(error, "Không thể kiểm tra phiên đăng nhập."));
          }
        }
      } finally {
        if (!cancelled) {
          setAuthStatus("ready");
        }
      }
    })();

    return () => {
      cancelled = true;
      requestController.abort();
    };
  }, [returnToLogin]);

  useEffect(() => {
    if (!workspaceQuery.error) {
      return;
    }
    if (isUnauthorizedError(workspaceQuery.error)) {
      returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      return;
    }
    showWikiToast(wikiErrorMessage(workspaceQuery.error, "Không thể tải dữ liệu Lumiere Explorer."));
  }, [returnToLogin, workspaceQuery.error]);

  useEffect(() => {
    if (!session) {
      return undefined;
    }

    const requestController = new AbortController();
    const checkSession = async () => {
      try {
        const result = await apiRequest<{ user: WikiUser | null }>("/auth/session", { signal: requestController.signal });
        sessionPollErrorShown.current = false;
        if (!result.user) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        }
      } catch (error) {
        if (requestController.signal.aborted) {
          return;
        }
        if (isUnauthorizedError(error)) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else if (!sessionPollErrorShown.current) {
          sessionPollErrorShown.current = true;
          showWikiToast(wikiErrorMessage(error, "Không thể kiểm tra phiên đăng nhập."));
        }
      }
    };

    const intervalId = window.setInterval(() => {
      void checkSession();
    }, 30_000);

    return () => {
      window.clearInterval(intervalId);
      requestController.abort();
    };
  }, [returnToLogin, session]);

  useEffect(() => {
    if (!session) {
      return undefined;
    }

    let refreshInFlight = false;
    const refreshWhenVisible = () => {
      if (document.visibilityState !== "visible" || refreshInFlight) {
        return;
      }

      refreshInFlight = true;
      void refreshWorkspace().finally(() => {
        refreshInFlight = false;
      });
    };

    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("pageshow", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("pageshow", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshWorkspace, session]);

  useEffect(() => {
    if (authStatus !== "ready") {
      return;
    }

    if (mode === "login" && session) {
      router.replace("/explorer");
    }
  }, [authStatus, mode, router, session]);

  const normalizedQuery = normalizeWikiSearchQuery(query);
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(normalizedQuery);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearchQuery(normalizedQuery);
      setSearchPage(1);
      setSearchItems([]);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [normalizedQuery]);
  const searchQuery = useWikiSearchQuery(debouncedSearchQuery, {
    enabled: Boolean(session) && mode === "explorer",
    page: searchPage,
  });
  useEffect(() => {
    if (!searchQuery.data) {
      return;
    }
    setSearchItems((current) => {
      if (searchPage === 1) {
        return searchQuery.data.items;
      }
      const seen = new Set(current.map((item) => `${item.kind}:${item.id}`));
      return [...current, ...searchQuery.data.items.filter((item) => !seen.has(`${item.kind}:${item.id}`))];
    });
  }, [searchPage, searchQuery.data]);
  const searchResults = useMemo(
    () => normalizedQuery
      ? mapWikiSearchResults(data?.categories ?? [], data?.flows ?? [], data?.documents ?? [], searchItems)
      : [],
    [data, normalizedQuery, searchItems],
  );
  const visibleUploadedFlows = useMemo(() => {
    if (!data) {
      return [];
    }
    return data.flows.filter((flow) => flow.categoryId === selectedCategoryId);
  }, [data, selectedCategoryId]);
  const visibleDocuments = useMemo(() => {
    if (!data) {
      return [];
    }
    return data.documents.filter((document) => document.categoryId === selectedCategoryId);
  }, [data, selectedCategoryId]);

  const searchFlowCount = searchResults.filter((result) => result.kind === "flow").length;
  const searchDocumentCount = searchResults.filter((result) => result.kind === "document").length;
  const searchTotal = searchQuery.data?.total ?? searchResults.length;
  const directorySummary = normalizedQuery
    ? `${searchTotal} kết quả theo tên tệp · ${searchFlowCount + searchDocumentCount} tệp`
    : `${visibleUploadedFlows.length + visibleDocuments.length} tệp · ${data?.categories.length ?? 0} thư mục`;

  const isAdmin = session?.role === "admin";

  const refreshTrashState = useCallback(async () => {
    if (!session || !isAdmin || mode !== "explorer") {
      setHasTrashItems(false);
      return;
    }

    try {
      const trash = await apiRequest<WikiTrashData>("/wiki/trash");
      setHasTrashItems(trash.categories.length + trash.flows.length + trash.documents.length > 0);
    } catch (error) {
      if (isUnauthorizedError(error)) {
        returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      }
    }
  }, [isAdmin, mode, returnToLogin, session]);

  useEffect(() => {
    void refreshTrashState();
  }, [refreshTrashState]);

  const handleSelectCategory = (categoryId: string | null) => {
    navigateToCategory(categoryId);
  };

  useEffect(() => {
    if (!data) {
      clearSelection();
      return;
    }
    const available = new Set([
      ...data.categories.map((category) => "category:" + category.id),
      ...data.flows.map((flow) => "flow:" + flow.id),
      ...data.documents.map((document) => "document:" + document.id),
    ]);
    const currentSelection = useWikiWorkspaceStore.getState().selection;
    const nextSelection = currentSelection.filter((item) => available.has(item.kind + ":" + item.id));
    if (nextSelection.length !== currentSelection.length) {
      setSelection(nextSelection);
    }
  }, [clearSelection, data, setSelection]);

  const handleCopySelection = () => {
    if (!isAdmin || selection.length === 0) {
      return;
    }
    if (selection.some((item) => item.kind === "document")) {
      showWikiToast("PDF, Markdown và hình ảnh hiện chưa hỗ trợ sao chép trong Finder.", "warning");
      return;
    }
    copySelection(selection);
    void invalidateWikiWorkspaceCache(queryClient);
    showWikiToast("Đã chọn " + selection.length + " mục để sao chép. Mở thư mục đích rồi nhấn ⌘/Ctrl+V để xem xác nhận.", "success");
  };

  const handleCutSelection = () => {
    if (!isAdmin || selection.length === 0) {
      return;
    }
    if (selection.some((item) => item.kind === "document")) {
      showWikiToast("PDF, Markdown và hình ảnh hiện chưa hỗ trợ di chuyển trong Finder.", "warning");
      return;
    }
    cutSelection(selection);
    void invalidateWikiWorkspaceCache(queryClient);
    showWikiToast("Đã chọn " + selection.length + " mục để di chuyển. Mở thư mục đích rồi nhấn ⌘/Ctrl+V để xem xác nhận.", "success");
  };

  const executePaste = async (
    clipboardState: WikiClipboardState,
    destinationCategoryId: string | null,
  ): Promise<void> => {
    if (!isAdmin || !data || directoryMutationBusy) {
      return;
    }

    dismissWikiToasts();
    setDirectoryMutationBusy(true);
    try {
      const result = await apiRequest<WikiApiData & {
        paste: { mode: "copy" | "cut"; categoryCount: number; flowCount: number };
      }>("/wiki/items/paste", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: clipboardState.mode,
          items: clipboardState.items,
          destinationCategoryId,
        }),
      });
      queryClient.setQueryData(wikiQueryKeys.workspace, result);
      void invalidateWikiWorkspaceCache(queryClient);
      void invalidateWikiSearchCache(queryClient);
      clearClipboard();
      clearSelection();
      const total = result.paste.categoryCount + result.paste.flowCount;
      showWikiToast(
        result.paste.mode === "copy"
          ? "Đã sao chép " + total + " mục vào thư mục hiện tại."
          : "Đã di chuyển " + total + " mục vào thư mục hiện tại.",
        "success",
      );
    } catch (error) {
      if (isUnauthorizedError(error)) {
        returnToLogin("Phiên quản trị đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể dán mục vào thư mục hiện tại."));
      }
    } finally {
      setDirectoryMutationBusy(false);
    }
  };

  const handlePaste = (destinationCategoryId: string | null = selectedCategoryId) => {
    if (!isAdmin || !data || !hasClipboardItems || !clipboard || directoryMutationBusy || confirmRequest) {
      return;
    }

    const clipboardState = clipboard;
    const blockedReason = getPasteBlockedReason(data, clipboardState, destinationCategoryId);
    if (blockedReason) {
      showWikiToast(blockedReason);
      return;
    }
    const previewEntries = getPastePreviewEntries(data, clipboardState);
    if (previewEntries.length === 0) {
      clearClipboard();
      showWikiToast("Các tệp hoặc thư mục trong bảng nhớ tạm không còn tồn tại.");
      return;
    }

    const categoryCount = previewEntries.filter((entry) => entry.kind === "category").length;
    const flowCount = previewEntries.filter((entry) => entry.kind === "flow").length;
    const actionLabel = clipboardState.mode === "copy" ? "sao chép" : "di chuyển";
    const itemSummary = [
      categoryCount > 0 ? `${categoryCount} thư mục` : "",
      flowCount > 0 ? `${flowCount} tệp` : "",
    ].filter(Boolean).join(" và ");

    dismissWikiToasts();
    setConfirmRequest({
      title: `Xác nhận ${actionLabel} mục?`,
      message: `Bạn sắp ${actionLabel} ${itemSummary} vào thư mục đích bên dưới. Hãy kiểm tra danh sách trước khi tiếp tục.`,
      confirmLabel: clipboardState.mode === "copy" ? "Sao chép" : "Di chuyển",
      cancelLabel: "Quay lại",
      tone: "warning",
      details: (
        <PasteConfirmationDetails
          destinationLabel={categoryLabel(data.categories, destinationCategoryId)}
          entries={previewEntries}
          categoryCount={categoryCount}
          flowCount={flowCount}
        />
      ),
      onConfirm: () => executePaste(clipboardState, destinationCategoryId),
    });
  };

  const handleDeleteSelection = () => {
    if (!data || !isAdmin || selection.length === 0 || directoryMutationBusy) {
      return;
    }
    if (selection.length === 1) {
      const item = selection[0];
      if (item.kind === "category") {
        const category = data.categories.find((candidate) => candidate.id === item.id);
        if (category) {
          void handleDeleteCategory(category);
        }
      } else if (item.kind === "document") {
        const document = data.documents.find((candidate) => candidate.id === item.id);
        if (document) {
          void handleDeleteDocument(document);
        }
      } else {
        const flow = data.flows.find((candidate) => candidate.id === item.id);
        if (flow) {
          void handleDeleteFlow(flow);
        }
      }
      return;
    }

    const selectedItems = [...selection];
    const requestedCategoryIds = selectedItems
      .filter((item) => item.kind === "category")
      .map((item) => item.id);
    const categoryById = new Map(data.categories.map((category) => [category.id, category]));
    const categoryIsInside = (categoryId: string, ancestorId: string) => {
      const visited = new Set<string>();
      let current = categoryById.get(categoryId);
      while (current && !visited.has(current.id)) {
        if (current.id === ancestorId) {
          return true;
        }
        visited.add(current.id);
        current = current.parentId ? categoryById.get(current.parentId) : undefined;
      }
      return false;
    };
    const selectedCategoryIds = requestedCategoryIds.filter((categoryId) =>
      !requestedCategoryIds.some((ancestorId) => ancestorId !== categoryId && categoryIsInside(categoryId, ancestorId)));
    const selectedFlowIds = new Set(
      selectedItems.filter((item) => item.kind === "flow").map((item) => item.id),
    );
    const selectedDocumentIds = new Set(
      selectedItems.filter((item) => item.kind === "document").map((item) => item.id),
    );
    const categoryImpact = getCategoryDeleteImpact(data, selectedCategoryIds);
    const affectedCategoryIds = new Set([
      ...selectedCategoryIds,
      ...categoryImpact.descendantCategories.map((category) => category.id),
    ]);
    const directlyDeletedFlows = data.flows.filter((flow) => selectedFlowIds.has(flow.id) && (!flow.categoryId || !affectedCategoryIds.has(flow.categoryId)));
    const directlyDeletedDocuments = data.documents.filter((document) => selectedDocumentIds.has(document.id) && (!document.categoryId || !affectedCategoryIds.has(document.categoryId)));
    const itemsToDelete: WikiSelectionItem[] = [
      ...selectedCategoryIds.map((id) => ({ kind: "category" as const, id })),
      ...directlyDeletedFlows.map((flow) => ({ kind: "flow" as const, id: flow.id })),
      ...directlyDeletedDocuments.map((document) => ({ kind: "document" as const, id: document.id })),
    ];
    const selectedLabels = itemsToDelete
      .map((item) => item.kind === "category"
        ? data.categories.find((category) => category.id === item.id)?.label
        : item.kind === "flow"
          ? data.flows.find((flow) => flow.id === item.id)?.title
          : data.documents.find((document) => document.id === item.id)?.title)
      .filter((label): label is string => Boolean(label));
    const executeDelete = async () => {
      dismissWikiToasts();
      setDirectoryMutationBusy(true);
      try {
        let nextData = data;
        for (const item of itemsToDelete) {
          if (item.kind === "category") {
            const result = await apiRequest<WikiApiData & { deletedCategoryId: string }>(
              "/wiki/categories/" + encodeURIComponent(item.id),
              { method: "DELETE" },
            );
            nextData = result;
          } else if (item.kind === "flow") {
            const result = await apiRequest<WikiApiData & { deletedFlowId: string }>(
              "/wiki/flows/" + encodeURIComponent(item.id),
              { method: "DELETE" },
            );
            nextData = result;
          } else {
            const result = await apiRequest<WikiApiData & { deletedDocumentId: string }>(
              "/wiki/documents/" + encodeURIComponent(item.id),
              { method: "DELETE" },
            );
            nextData = result;
          }
        }
        queryClient.setQueryData(wikiQueryKeys.workspace, nextData);
        setHasTrashItems(true);
        clearSelection();
        showWikiToast("Đã chuyển " + selectedLabels.length + " mục đã chọn vào Thùng rác.", "success");
      } catch (error) {
        if (isUnauthorizedError(error)) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
        showWikiToast(wikiErrorMessage(error, "Không thể xoá các tệp hoặc thư mục đã chọn."));
        }
      } finally {
        setDirectoryMutationBusy(false);
      }
    };

    setConfirmRequest({
      title: "Chuyển " + selectedLabels.length + " mục vào Thùng rác?",
      message: selectedCategoryIds.length > 0
        ? "Toàn bộ thư mục con và tệp bên trong thư mục đã chọn cũng sẽ vào Thùng rác, giữ nguyên vị trí để có thể khôi phục."
        : "Các tệp sau sẽ được chuyển vào Thùng rác: " + selectedLabels.slice(0, 4).join(", ") + (selectedLabels.length > 4 ? "…" : "") + ".",
      confirmLabel: "Chuyển vào Thùng rác",
      tone: "warning",
      details: selectedCategoryIds.length > 0 ? (
        <CategoryDeleteConfirmationDetails
          categories={data.categories}
          impact={categoryImpact}
          directlyDeletedFlows={directlyDeletedFlows}
          directlyDeletedDocuments={directlyDeletedDocuments}
        />
      ) : undefined,
      onConfirm: executeDelete,
    });
  };

  useEffect(() => {
    if (!session || !data || !isAdmin || adminDeepLinkHandledRef.current) {
      return;
    }

    const url = new URL(window.location.href);
    const commandName = url.searchParams.get("adminCommand");
    if (!commandName) {
      return;
    }

    const resolveCategoryId = (value: string | null) => {
      if (!value || value === "root") {
        return null;
      }
      return data.categories.some((category) => category.id === value) ? value : null;
    };

    let command: WikiAdminCommandRequest | null = null;
    if (commandName === "create-category") {
      command = { type: "create-category", parentId: resolveCategoryId(url.searchParams.get("parent")) };
    } else if (commandName === "upload-flow") {
      command = { type: "upload-flow", categoryId: resolveCategoryId(url.searchParams.get("category")) };
    } else if (commandName === "edit-category") {
      const categoryId = url.searchParams.get("category");
      if (categoryId && data.categories.some((category) => category.id === categoryId)) {
        command = { type: "edit-category", categoryId };
      }
    } else if (commandName === "edit-flow") {
      const flowId = url.searchParams.get("flow");
      if (flowId && data.flows.some((flow) => flow.id === flowId)) {
        command = { type: "edit-flow", flowId };
      }
    } else if (commandName === "users") {
      command = { type: "users" };
    } else if (commandName === "backup") {
      command = { type: "backup" };
    } else if (commandName === "restore") {
      command = { type: "restore" };
    } else if (commandName === "trash") {
      command = { type: "trash" };
    }

    adminDeepLinkHandledRef.current = true;
    url.searchParams.delete("adminCommand");
    url.searchParams.delete("parent");
    url.searchParams.delete("category");
    url.searchParams.delete("flow");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    if (command) {
      setAdminCommand(command);
    }
  }, [data, isAdmin, session]);

  const handleAdminCommand = (command: WikiAdminCommandRequest) => {
    if (isAdmin) {
      setAdminCommand(command);
    }
  };

  const handleOpenTrash = () => {
    if (isAdmin) {
      setAdminCommand({ type: "trash" });
      void refreshTrashState();
    }
  };

  const handleDesktopCommand = (command: MacDesktopCommand) => {
    if (command === "trash") {
      handleOpenTrash();
    } else {
      setAdminCommand(null);
    }
  };

  const isSettingsCommand = adminCommand?.type === "users"
    || adminCommand?.type === "backup"
    || adminCommand?.type === "restore"
    || adminCommand?.type === "audit";

  const handleDocumentFileDrop = (files: File[], categoryId: string | null) => {
    if (!isAdmin) {
      return;
    }

    const hasRelativePath = files.some((file) => Boolean((file as File & { webkitRelativePath?: string }).webkitRelativePath));
    if (files.length === 1 && !hasRelativePath) {
      setAdminCommand({ type: "upload-file", categoryId, file: files[0] });
      return;
    }

    handleFolderDrop(createWikiFilesDropManifest(files), categoryId);
  };

  const handleFolderDrop = (manifest: WikiFolderDropManifest, categoryId: string | null) => {
    if (!isAdmin) {
      return;
    }
    if (manifest.errors.some((error) => /vượt quá|giới hạn/.test(error))) {
      showWikiToast(manifest.errors.join(" "), "warning");
      return;
    }
    const eligibleCount = manifest.entries.filter((entry) => entry.status === "eligible").length;
    if (eligibleCount === 0) {
      showWikiToast(
        manifest.errors[0] ?? "Thư mục không có tệp .archify, PDF, Markdown hoặc hình ảnh PNG/JPEG/GIF/WebP hợp lệ để tải lên.",
        "warning",
      );
      return;
    }
    setAdminCommand({ type: "upload-file", categoryId, manifest });
  };

  const handleFolderUploadCompleted = useCallback((progress: FolderUploadProgress) => {
    void refreshWorkspace();
    void invalidateWikiSearchCache(queryClient);
    if (progress.status === "completed") {
      showWikiToast("Đã lưu toàn bộ tệp hợp lệ trong thư mục.", "success");
    } else if (progress.status === "completed_with_errors") {
      showWikiToast("Đã tải thư mục lên. Hãy xem lại các tệp bị bỏ qua hoặc thất bại.", "warning");
    } else {
      showWikiToast("Việc tải thư mục lên kết thúc trước khi lưu được tệp hợp lệ.", "warning");
    }
  }, [queryClient, refreshWorkspace]);

  const handleDeleteCategory = async (category: WikiCategory) => {
    if (!data || directoryMutationBusy) {
      return;
    }

    const impact = getCategoryDeleteImpact(data, [category.id]);
    const childCount = impact.descendantCategories.length;
    const flowCount = impact.flows.length;
    const documentCount = impact.documents.length;
    const effects = [
      childCount > 0 ? `${childCount} thư mục con cũng vào Thùng rác` : "",
      flowCount + documentCount > 0 ? `${flowCount + documentCount} tệp cũng vào Thùng rác` : "",
    ].filter(Boolean);

    const executeDelete = async () => {
      dismissWikiToasts();
      setDirectoryMutationBusy(true);
      try {
        const result = await apiRequest<WikiApiData & { deletedCategoryId: string }>(
          `/wiki/categories/${encodeURIComponent(category.id)}`,
          { method: "DELETE" },
        );
        queryClient.setQueryData(wikiQueryKeys.workspace, result);
        setHasTrashItems(true);
        void invalidateWikiSearchCache(queryClient);
        if (selectedCategoryId === category.id || (selectedCategoryId && !result.categories.some((item) => item.id === selectedCategoryId))) {
          navigateToCategory(null);
        }
        const movedChildrenMessage = childCount > 0 ? ` ${childCount} thư mục con cũng đã vào Thùng rác.` : "";
        const movedFilesMessage = flowCount + documentCount > 0 ? ` ${flowCount + documentCount} tệp cũng đã vào Thùng rác.` : "";
        showWikiToast(`Đã chuyển thư mục "${category.label}" vào Thùng rác.${movedChildrenMessage}${movedFilesMessage}`, "success");
      } catch (error) {
        if (isUnauthorizedError(error)) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
          showWikiToast(wikiErrorMessage(error, "Không thể xoá thư mục."));
        }
      } finally {
        setDirectoryMutationBusy(false);
      }
    };

    setConfirmRequest({
      title: `Chuyển thư mục "${category.label}" vào Thùng rác?`,
      message: `${effects.length > 0 ? `${effects.join(" và ")}. ` : ""}Thư mục và nội dung sẽ giữ nguyên vị trí, có thể khôi phục trong Thùng rác.`,
      confirmLabel: "Chuyển vào Thùng rác",
      tone: "warning",
      details: <CategoryDeleteConfirmationDetails categories={data.categories} impact={impact} />,
      onConfirm: executeDelete,
    });
  };

  const handleDeleteFlow = async (flow: { id: string; title: string }) => {
    if (!data || directoryMutationBusy) {
      return;
    }

    const executeDelete = async () => {
      dismissWikiToasts();
      setDirectoryMutationBusy(true);
      try {
        const result = await apiRequest<WikiApiData & { deletedFlowId: string }>(
          `/wiki/flows/${encodeURIComponent(flow.id)}`,
          { method: "DELETE" },
        );
        queryClient.setQueryData(wikiQueryKeys.workspace, result);
        setHasTrashItems(true);
        void invalidateWikiSearchCache(queryClient);
        clearSelection();
        showWikiToast(`Đã chuyển tệp "${flow.title}" vào Thùng rác.`, "success");
      } catch (error) {
        if (isUnauthorizedError(error)) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
          showWikiToast(wikiErrorMessage(error, "Không thể xoá tệp."));
        }
      } finally {
        setDirectoryMutationBusy(false);
      }
    };

    setConfirmRequest({
      title: `Chuyển tệp "${flow.title}" vào Thùng rác?`,
      message: "Gói archive và dữ liệu đã giải nén vẫn được giữ lại để có thể khôi phục.",
      confirmLabel: "Chuyển vào Thùng rác",
      tone: "warning",
      onConfirm: executeDelete,
    });
  };

  const handleDeleteDocument = async (document: WikiDocument) => {
    if (!data || directoryMutationBusy) {
      return;
    }

    const executeDelete = async () => {
      dismissWikiToasts();
      setDirectoryMutationBusy(true);
      try {
        const result = await apiRequest<WikiApiData & { deletedDocumentId: string }>(
          `/wiki/documents/${encodeURIComponent(document.id)}`,
          { method: "DELETE" },
        );
        queryClient.setQueryData(wikiQueryKeys.workspace, result);
        setHasTrashItems(true);
        void invalidateWikiSearchCache(queryClient);
        clearSelection();
        showWikiToast(`Đã chuyển tệp "${document.title}" vào Thùng rác.`, "success");
      } catch (error) {
        if (isUnauthorizedError(error)) {
          returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
        } else {
          showWikiToast(wikiErrorMessage(error, "Không thể xoá tệp."));
        }
      } finally {
        setDirectoryMutationBusy(false);
      }
    };

    setConfirmRequest({
      title: `Chuyển tệp "${document.title}" vào Thùng rác?`,
      message: "Tệp gốc và nội dung tệp vẫn được giữ lại để có thể khôi phục.",
      confirmLabel: "Chuyển vào Thùng rác",
      tone: "warning",
      onConfirm: executeDelete,
    });
  };

  const handleRequestOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    dismissWikiToasts();
    const normalizedEmail = normalizeEmailInput(email);
    const emailError = emailValidationMessage(normalizedEmail);
    if (emailError) {
      showWikiToast(emailError);
      return;
    }

    setEmail(normalizedEmail);
    setAuthBusy(true);
    try {
      const result = await apiRequest<OtpResponse>("/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      setOtpRequested(true);
      setOtp("");
      startResendCooldown(result.resendAvailableInSeconds);
      showWikiToast(
        result.devCode
          ? `Đã tạo OTP môi trường dev: ${result.devCode}`
          : "Nếu email được cấp quyền, mã OTP đã được gửi.",
        "success",
      );
    } catch (error) {
      showWikiToast(wikiErrorMessage(error, "Không thể gửi OTP."));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (authBusy || resendSecondsRemaining > 0) {
      return;
    }

    const normalizedEmail = normalizeEmailInput(email);
    const emailError = emailValidationMessage(normalizedEmail);
    if (emailError) {
      showWikiToast(emailError);
      return;
    }

    dismissWikiToasts();
    setEmail(normalizedEmail);
    setAuthBusy(true);
    try {
      const result = await apiRequest<OtpResponse>("/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      setOtp("");
      setOtpRequested(true);
      startResendCooldown(result.resendAvailableInSeconds);
      showWikiToast(
        result.devCode
          ? `Đã tạo OTP môi trường dev: ${result.devCode}`
          : "Nếu email được cấp quyền, mã OTP đã được gửi lại.",
        "success",
      );
    } catch (error) {
      showWikiToast(wikiErrorMessage(error, "Không thể gửi lại OTP."));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    dismissWikiToasts();
    const normalizedEmail = normalizeEmailInput(email);
    const emailError = emailValidationMessage(normalizedEmail);
    if (emailError) {
      showWikiToast(emailError);
      return;
    }
    const normalizedOtp = otp.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(normalizedOtp)) {
      showWikiToast("Mã OTP phải gồm 6 ký tự chữ và số.");
      return;
    }

    setEmail(normalizedEmail);
    setAuthBusy(true);
    try {
      const result = await apiRequest<{ user: WikiUser }>("/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, code: normalizedOtp }),
      });
      clearWikiQueryCache(queryClient);
      setOtp("");
      setOtpRequested(false);
      setResendAvailableAt(null);
      setResendSecondsRemaining(0);
      showWikiToast("Đăng nhập thành công vào Lumiere Explorer.", "success");
      if (mode === "login") {
        router.replace("/explorer");
      } else {
        setSession(result.user);
      }
    } catch (error) {
      if (isUnauthorizedError(error)) {
        returnToLogin("Phiên đăng nhập đã bị kết thúc vì tài khoản này đăng nhập trên thiết bị khác.");
      } else {
        showWikiToast(wikiErrorMessage(error, "Không thể xác nhận OTP."));
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleBackToEmail = () => {
    dismissWikiToasts();
    setOtpRequested(false);
    setOtp("");
    setResendAvailableAt(null);
    setResendSecondsRemaining(0);
  };

  const handleLogout = async () => {
    dismissWikiToasts();
    try {
      await apiRequest<{ ok: true }>("/auth/logout", { method: "POST" });
      returnToLogin();
      setEmail("");
      showWikiToast("Bạn đã đăng xuất khỏi Lumiere Explorer.", "success");
    } catch (error) {
      showWikiToast(wikiErrorMessage(error, "Không thể đăng xuất khỏi Lumiere Explorer."));
    }
  };

  const renderContent = () => {
    const workspaceNeedsInitialLoad = mode !== "login" && Boolean(session) && workspaceQuery.isPending && !data;
    if (authStatus === "loading" || workspaceNeedsInitialLoad || (mode === "login" && Boolean(session))) {
      const label = authStatus === "loading"
        ? "Đang mở Lumiere Explorer..."
        : "Đang tải dữ liệu Lumiere Explorer...";
      return <div className="wiki-loading-screen"><WikiBrandLoader label={label} /></div>;
    }

    if (!session) {
      return (
        <AuthCard
          email={email}
          setEmail={setEmail}
          otp={otp}
          setOtp={setOtp}
          otpRequested={otpRequested}
          busy={authBusy}
          resendSecondsRemaining={resendSecondsRemaining}
          onRequestOtp={handleRequestOtp}
          onVerifyOtp={handleVerifyOtp}
          onResendOtp={handleResendOtp}
          onBack={handleBackToEmail}
        />
      );
    }

    if (workspaceQuery.isError && !data) {
      return (
        <div className="wiki-loading-screen">
          <p>Không thể tải dữ liệu Lumiere Explorer.</p>
          <button className="wiki-primary-button" type="button" onClick={() => void refreshWorkspace()}>Thử lại</button>
        </div>
      );
    }

    return (
      <div className={`wiki-app-shell${mode === "explorer" ? " wiki-app-shell-desktop" : ""}`}>
        {mode === "profile" ? (
          <>
            <header className="wiki-app-topbar">
              <Link className="wiki-app-brand" href="/explorer" aria-label="Lumiere Explorer">
                <Image className="wiki-app-avatar" src="/lumiere-explorer-icon.png" alt="Lumiere Explorer" width={52} height={52} priority />
                <span><strong>Lumiere</strong><small>Explorer</small></span>
              </Link>
              <div className="wiki-app-user">
                <Link
                  className="wiki-profile-trigger"
                  href="/profile"
                  aria-label={`Mở hồ sơ người dùng ${session.displayName}`}
                >
                  <span className="wiki-profile-trigger-copy">
                    <strong>{session.displayName}</strong>
                  </span>
                  {session.avatarUrl ? <img className="wiki-profile-trigger-avatar" src={apiUrl(session.avatarUrl)} alt="" /> : <UserCircle size={28} weight="duotone" aria-hidden="true" />}
                </Link>
              </div>
            </header>
            <WikiProfilePage
              data={data!}
              session={session}
              isAdmin={isAdmin}
              adminCommand={adminCommand}
              onAdminCommand={handleAdminCommand}
              onAdminCommandChange={setAdminCommand}
              onSessionChange={setSession}
              onSessionEnded={returnToLogin}
              onLogout={() => void handleLogout()}
            />
          </>
        ) : (
          <MacDesktopShell
            session={session}
            isAdmin={isAdmin}
            hasTrashItems={hasTrashItems}
            activeCommand={adminCommand?.type === "trash" ? "trash" : "finder"}
            onOpenCommand={handleDesktopCommand}
            onLogout={() => void handleLogout()}
            onSettingsOpenChange={(open) => {
              setSettingsOpen(open);
              if (!open) {
                setAdminCommand((current) => isSettingsCommand ? null : current);
              }
            }}
            settings={
              <WikiProfilePage
                data={data!}
                session={session}
                isAdmin={isAdmin}
                presentation="settings"
                adminCommand={adminCommand}
                onAdminCommand={handleAdminCommand}
                onAdminCommandChange={setAdminCommand}
                onSessionChange={setSession}
                onSessionEnded={returnToLogin}
                onLogout={() => void handleLogout()}
              />
            }
            reader={readerContent}
            readerOpenKey={readerOpenKey}
            onReaderClose={() => setReaderTarget(null)}
            onReaderEmptyClick={() => showWikiToast("Chưa có tệp nào đang mở. Hãy chọn một tệp trong Tệp để mở trong Trình đọc file.", "info")}
            totp={<WikiTotpTool key={totpOpenKey} />}
            onTotpOpenChange={(open) => {
              if (!open) {
                // Remount on next open so any in-memory secret/code is discarded.
                setTotpOpenKey((key) => key + 1);
              }
            }}
          >
            <div className="mac-finder-content">
              <div className="wiki-tree-home-layout">
                <main className="wiki-app-main">
              {adminCommand?.type === "trash" ? (
                <>
                  <section className="wiki-explorer-tool-content" aria-label="Nội dung Thùng rác">
                    <AdminCommandCenter
                      data={data!}
                      session={session}
                      command={adminCommand}
                      onCommandChange={setAdminCommand}
                      onSessionEnded={returnToLogin}
                      onFolderUploadCompleted={handleFolderUploadCompleted}
                      onTrashStateChange={setHasTrashItems}
                      presentation="page"
                    />
                  </section>
                </>
              ) : (
                <>
                  <section className="wiki-content-section" aria-labelledby="directory-title">
                    <WikiFlowDirectory
                      categories={data?.categories ?? []}
                      uploadedFlows={data?.flows ?? []}
                      documents={data?.documents ?? []}
                      query={query}
                      directorySummary={directorySummary}
                      onQueryChange={setQuery}
                      searchResults={searchResults}
                      searchLoading={Boolean(normalizedQuery) && (searchQuery.isLoading || searchQuery.isFetching)}
                      searchError={searchQuery.error ? wikiErrorMessage(searchQuery.error, "Không thể tìm theo tên file.") : null}
                      searchHasMore={Boolean(searchQuery.data && searchItems.length < searchQuery.data.total)}
                      onSearchPageNext={() => setSearchPage((page) => page + 1)}
                      isAdmin={isAdmin}
                      onSelectCategory={handleSelectCategory}
                      onAdminCommand={handleAdminCommand}
                      onFilesDrop={handleDocumentFileDrop}
                      onFolderDrop={handleFolderDrop}
                      onDeleteCategory={handleDeleteCategory}
                      onDeleteFlow={handleDeleteFlow}
                      onDeleteDocument={handleDeleteDocument}
                      onCopySelection={handleCopySelection}
                      onCutSelection={handleCutSelection}
                      onPaste={(destinationCategoryId) => void handlePaste(destinationCategoryId)}
                      pasteBlockedReasonForDestination={getPasteBlockedReasonForDestination}
                      onDeleteSelection={handleDeleteSelection}
                      onOpenReader={setReaderTarget}
                    />
                  </section>
                </>
              )}
                </main>
              </div>
            </div>
          </MacDesktopShell>
        )}

        {isAdmin && data && mode !== "profile" && adminCommand?.type !== "trash" && !(settingsOpen && isSettingsCommand) ? (
          <AdminCommandCenter
            data={data}
            session={session}
            command={adminCommand}
            onCommandChange={setAdminCommand}
            onSessionEnded={returnToLogin}
            onFolderUploadCompleted={handleFolderUploadCompleted}
            onTrashStateChange={setHasTrashItems}
          />
        ) : null}

        <WikiConfirmModal request={confirmRequest} onCancel={() => setConfirmRequest(null)} />

      </div>
    );
  };

  return (
    <main className="wiki-root-page">
      {renderContent()}
    </main>
  );
}
