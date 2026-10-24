import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, FilePdf, MagnifyingGlass } from "@phosphor-icons/react";

import { guideHref, onboardingSteps, type OnboardingStep } from "../lib/onboarding-steps";

export function OnboardingCopy({
  currentStep,
  currentIndex,
  transitionDirection,
  onSelect,
}: {
  currentStep: OnboardingStep;
  currentIndex: number;
  transitionDirection: "forward" | "backward";
  onSelect: (index: number) => void;
}) {
  const isLastStep = currentIndex === onboardingSteps.length - 1;

  return (
  <div
    className={`wiki-landing-onboarding-copy is-step-${transitionDirection}`}
    key={`copy-${currentStep.label}`}
  >
    <span className="wiki-landing-onboarding-kicker">{currentStep.kicker}</span>
    <h1 id="onboarding-title">{currentStep.title}</h1>
    <p>{currentStep.copy}</p>

    <ul className="wiki-landing-onboarding-points">
      {currentStep.points.map((point) => (
        <li key={point}>
          <Check size={16} weight="bold" aria-hidden="true" />
          <span>{point}</span>
        </li>
      ))}
    </ul>

    <div className="wiki-landing-onboarding-actions">
      <button
        className="wiki-landing-onboarding-back"
        type="button"
        onClick={() => onSelect(Math.max(0, currentIndex - 1))}
        disabled={currentIndex === 0}
      >
        <ArrowLeft size={17} weight="bold" aria-hidden="true" />
        Quay lại
      </button>
      {isLastStep ? (
        <Link className="wiki-landing-onboarding-next" href="/explorer">
          Mở Lumiere Explorer
          <ArrowUpRight size={17} weight="bold" aria-hidden="true" />
        </Link>
      ) : (
        <button
          className="wiki-landing-onboarding-next"
          type="button"
          onClick={() => onSelect(Math.min(onboardingSteps.length - 1, currentIndex + 1))}
        >
          Tiếp tục
          <ArrowRight size={17} weight="bold" aria-hidden="true" />
        </button>
      )}
    </div>

    <div className="wiki-landing-onboarding-secondary-links">
      <Link href={guideHref}>
        <FilePdf size={15} weight="duotone" aria-hidden="true" />
        Xem hướng dẫn PDF
      </Link>
      <Link href="/explorer/login">
        <MagnifyingGlass size={15} weight="duotone" aria-hidden="true" />
        Đi thẳng tới đăng nhập
      </Link>
    </div>
  </div>
  );
}
