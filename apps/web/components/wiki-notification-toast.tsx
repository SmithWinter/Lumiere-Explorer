"use client";

import Image from "next/image";
import { X } from "@phosphor-icons/react";
import { useState } from "react";

import type { WikiToastTone } from "@/lib/wiki-notifications";

type WikiNotificationToastProps = {
  message: string;
  tone: WikiToastTone;
  onDismiss: () => void;
};

function formatNotificationTime() {
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}

export function WikiNotificationToast({ message, tone, onDismiss }: WikiNotificationToastProps) {
  const [time] = useState(formatNotificationTime);
  const [timestamp] = useState(() => new Date().toISOString());

  return (
    <article className="wiki-native-notification" data-tone={tone} role="status" aria-label={`Lumiere Explorer: ${message}`}>
      <Image
        className="wiki-native-notification-icon"
        src="/lumiere-explorer-icon.png"
        alt=""
        width={40}
        height={40}
        aria-hidden="true"
      />
      <div className="wiki-native-notification-copy">
        <div className="wiki-native-notification-meta">
          <strong>Lumiere Explorer</strong>
          <time dateTime={timestamp}>{time}</time>
        </div>
        <p>{message}</p>
      </div>
      <button className="wiki-native-notification-close" type="button" aria-label="Đóng thông báo" onClick={onDismiss}>
        <X size={16} weight="bold" aria-hidden="true" />
      </button>
    </article>
  );
}
