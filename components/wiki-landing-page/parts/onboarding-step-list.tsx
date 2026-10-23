import { Check, LockKey } from "@phosphor-icons/react";

import { onboardingSteps } from "../lib/onboarding-steps";

export function OnboardingStepList({
  currentIndex,
  onSelect,
}: {
  currentIndex: number;
  onSelect: (index: number) => void;
}) {
  return (
  <aside className="wiki-landing-onboarding-steps" aria-label="Các bước giới thiệu">
    <div className="wiki-landing-onboarding-steps-heading">
      <span className="wiki-landing-onboarding-kicker">LUMIERE / WIKI OS</span>
      <strong>Thiết lập không gian</strong>
      <p>Đi qua vài bước để biết Lumiere Explorer hoạt động như thế nào.</p>
    </div>

    <ol>
      {onboardingSteps.map((step, index) => {
        const isCurrent = index === currentIndex;
        const isDone = index < currentIndex;
        return (
          <li key={step.label}>
            <button
              className={isCurrent ? "is-current" : undefined}
              type="button"
              aria-current={isCurrent ? "step" : undefined}
              onClick={() => onSelect(index)}
            >
              <span className="wiki-landing-onboarding-step-number">
                {isDone ? <Check size={14} weight="bold" aria-hidden="true" /> : `0${index + 1}`}
              </span>
              <span className="wiki-landing-onboarding-step-icon">{step.icon}</span>
              <span>{step.label}</span>
            </button>
          </li>
        );
      })}
    </ol>

    <div className="wiki-landing-onboarding-private-note">
      <LockKey size={16} weight="duotone" aria-hidden="true" />
      <span>Kho nội bộ dành cho workspace được cấp quyền.</span>
    </div>
  </aside>
  );
}
