"use client";

import { Toaster } from "sonner";

import { LUMIERE_TOAST_DURATION_MS } from "@/lib/wiki-notifications";

type WikiToasterProps = {
  offset: string;
  mobileOffset: string;
};

export function WikiToaster({ offset, mobileOffset }: WikiToasterProps) {
  return (
    <Toaster
      className="wiki-sonner-toaster"
      position="top-right"
      offset={offset}
      mobileOffset={mobileOffset}
      visibleToasts={3}
      expand={false}
      gap={8}
      theme="dark"
      closeButton={false}
      duration={LUMIERE_TOAST_DURATION_MS}
      toastOptions={{ duration: LUMIERE_TOAST_DURATION_MS }}
    />
  );
}
