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
