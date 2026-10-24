import { useEffect, useRef } from "react";

import type { WikiApiData, WikiUser } from "@/lib/wiki-types";
import type { WikiAdminCommandRequest } from "@/components/wiki-admin/admin-command-center";

type UseAdminDeepLinkOptions = {
  session: WikiUser | null;
  data: WikiApiData | null;
  isAdmin: boolean;
  onCommand: (command: WikiAdminCommandRequest) => void;
};

/** Opens the admin command named by `?adminCommand=...` once, then strips the parameters from the URL. */
export function useAdminDeepLink({ session, data, isAdmin, onCommand }: UseAdminDeepLinkOptions) {
  const adminDeepLinkHandledRef = useRef(false);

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
      onCommand(command);
    }
  }, [data, isAdmin, onCommand, session]);
}
