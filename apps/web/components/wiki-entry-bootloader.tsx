"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

import { WikiBrandLoader } from "@/components/wiki-brand-loader";

type BootLineKind = "ok" | "command" | "connecting" | "ready";

type BootLine = {
  id: string;
  text: string;
  kind: BootLineKind;
};

type BootPhase = "booting" | "ready";

type WikiEntryBootloaderProps = {
  children: ReactNode;
};

const NORMAL_BOOT_DURATION_MS = 3_000;

const bootLines = [
  { id: "kernel", text: "[  OK  ] Initializing kernel", kind: "ok" },
  { id: "volume", text: "[  OK  ] Mounting knowledge volume", kind: "ok" },
  { id: "ssh", text: "$ ssh operator@wiki.local", kind: "command" },
  { id: "resolve", text: "> Resolving wiki.local...", kind: "connecting" },
  { id: "handshake", text: "> Negotiating secure channel...", kind: "connecting" },
  { id: "host-key", text: "> Verifying host key...", kind: "connecting" },
  { id: "session", text: "[  OK  ] Remote session established", kind: "ok" },
  { id: "workspace", text: "[  OK  ] Mounting /workspace", kind: "ok" },
  { id: "finder", text: "[  OK  ] Launching Finder shell", kind: "ok" },
  { id: "ready", text: "SYSTEM READY", kind: "ready" },
] as const satisfies readonly BootLine[];

const lineRevealTimes = [150, 420, 760, 1_040, 1_320, 1_600, 1_920, 2_260, 2_580, 2_760] as const;

export function WikiEntryBootloader({ children }: WikiEntryBootloaderProps) {
  const [visibleLineCount, setVisibleLineCount] = useState(0);
  const [phase, setPhase] = useState<BootPhase>("booting");
  const [bootComplete, setBootComplete] = useState(false);
  const bootLogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];

    const completeBoot = () => {
      setVisibleLineCount(bootLines.length);
      setPhase("ready");
      setBootComplete(true);
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      completeBoot();
    } else {
      lineRevealTimes.forEach((delay, index) => {
        timers.push(
          setTimeout(() => {
            setVisibleLineCount(index + 1);
            if (index === bootLines.length - 1) {
              setPhase("ready");
            }
          }, delay),
        );
      });
      timers.push(setTimeout(completeBoot, NORMAL_BOOT_DURATION_MS));
    }

    return () => {
      timers.forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    const bootLog = bootLogRef.current;
    if (!bootLog) {
      return;
    }

    bootLog.scrollTop = bootLog.scrollHeight;
  }, [visibleLineCount]);

  if (bootComplete) {
    return children;
  }

  const currentLine = bootLines[visibleLineCount - 1]?.text ?? "Initializing Lumiere Explorer OS...";
  const progressPercent = Math.round((visibleLineCount / bootLines.length) * 100);

  return (
    <main
      className="wiki-landing-bootloader"
      data-bootloader="true"
      data-boot-progress={progressPercent}
      data-boot-state={phase}
      aria-labelledby="wiki-bootloader-title"
    >
      <div className="wiki-landing-bootloader-backdrop" aria-hidden="true" />

      <div className="wiki-landing-bootloader-content">
        <div className="wiki-landing-bootloader-loader" aria-hidden="true">
          <div className="wiki-landing-bootloader-signal">
            <span className="wiki-landing-bootloader-signal-orbit is-primary" />
            <span className="wiki-landing-bootloader-signal-orbit is-secondary" />
            <span className="wiki-landing-bootloader-signal-packet packet-a" />
            <span className="wiki-landing-bootloader-signal-packet packet-b" />
            <span className="wiki-landing-bootloader-signal-packet packet-c" />
          </div>
          <WikiBrandLoader label={currentLine} />
        </div>

        <div className="wiki-landing-bootloader-connector" aria-hidden="true">
          <span />
        </div>

        <div className="wiki-landing-bootloader-console">
          <div className="wiki-landing-bootloader-console-header" aria-hidden="true">
            <span>
              <i className="wiki-landing-bootloader-console-led" />
              REMOTE CHANNEL / 0
            </span>
            <span>{phase === "ready" ? "CHANNEL OPEN" : "HANDSHAKE IN PROGRESS"}</span>
          </div>

          <div
            className="wiki-landing-bootloader-log"
            id="wiki-bootloader-title"
            ref={bootLogRef}
            role="status"
            aria-live="polite"
            aria-busy={phase !== "ready"}
            aria-label="Nhật ký khởi động Lumiere Explorer OS"
          >
            {bootLines.slice(0, visibleLineCount).map((line) => (
              <p className="wiki-landing-bootloader-line" data-line-kind={line.kind} key={line.id}>
                {line.text}
              </p>
            ))}
            <p className="wiki-landing-bootloader-prompt" aria-hidden="true">
              <span>›</span>
              <span className={phase === "ready" ? "wiki-landing-bootloader-cursor is-ready" : "wiki-landing-bootloader-cursor"} />
            </p>
          </div>

          <div className="wiki-landing-bootloader-progress" aria-hidden="true">
            <span style={{ width: `${progressPercent}%` }} />
          </div>
        </div>
      </div>
    </main>
  );
}
