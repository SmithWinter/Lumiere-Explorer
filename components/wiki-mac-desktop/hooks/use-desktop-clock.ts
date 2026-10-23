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
