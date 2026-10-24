"use client";

import { SpinnerGap } from "@phosphor-icons/react";

type UploadActivityMeterProps = {
  label: string;
  detail: string;
  className?: string;
};

export function UploadActivityMeter({ label, detail, className }: UploadActivityMeterProps) {
  return (
    <div className={`wiki-upload-activity-meter${className ? ` ${className}` : ""}`} role="status" aria-live="polite">
      <div className="wiki-upload-activity-meter-copy">
        <SpinnerGap className="wiki-spin" size={19} aria-hidden="true" />
        <span>
          <strong>{label}</strong>
          <small>{detail}</small>
        </span>
      </div>
      <div className="wiki-upload-indeterminate-bar" aria-hidden="true"><span /></div>
    </div>
  );
}
