import { useEffect, useState } from "react";

/** Current time, refreshed every 30 s; null until the first client render. */
export function useDesktopClock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const updateClock = () => setNow(new Date());
    updateClock();
    const intervalId = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(intervalId);
  }, []);
  return now;
}

export function formatDesktopDateTime(date: Date | null) {
  if (!date) {
    return "—";
  }
  const dateText = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  const timeText = new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${dateText} · ${timeText}`;
}
