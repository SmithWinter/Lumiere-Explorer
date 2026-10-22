import { toast } from "sonner";

import { WikiNotificationToast } from "@/components/wiki-notification-toast";

export const LUMIERE_TOAST_DURATION_MS = 5_000;

export type WikiToastTone = "success" | "error" | "warning" | "info";

export function dismissWikiToasts(): void {
  toast.dismiss();
}

export function showWikiToast(message: string, tone: WikiToastTone = "error"): void {
  toast.custom(
    (id) => (
      <WikiNotificationToast
        message={message}
        tone={tone}
        onDismiss={() => toast.dismiss(id)}
      />
    ),
    { duration: LUMIERE_TOAST_DURATION_MS },
  );
}
