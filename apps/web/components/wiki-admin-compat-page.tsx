"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

function getFinderCommandUrl() {
  const source = new URLSearchParams(window.location.search);
  const tab = source.get("tab");
  const target = new URLSearchParams();

  if (tab === "category") {
    target.set("adminCommand", "create-category");
    target.set("parent", source.get("parent") || "root");
  } else if (tab === "upload") {
    target.set("adminCommand", "upload-flow");
    target.set("category", source.get("category") || "root");
  } else if (tab === "library" && source.get("flow")) {
    target.set("adminCommand", "edit-flow");
    target.set("flow", source.get("flow") as string);
  } else if (tab === "users") {
    target.set("adminCommand", "users");
  } else if (tab === "backup") {
    target.set("adminCommand", "backup");
  }

  const query = target.toString();
  return query ? `/explorer?${query}` : "/explorer";
}

/** Keep old /admin bookmarks usable while the Finder stays the only visible workspace. */
export function WikiAdminCompatPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace(getFinderCommandUrl());
  }, [router]);

  return <main className="wiki-loading-screen" aria-live="polite">Đang mở Finder...</main>;
}
