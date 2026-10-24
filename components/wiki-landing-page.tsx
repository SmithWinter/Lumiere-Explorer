"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { onboardingSteps } from "./wiki-landing-page/lib/onboarding-steps";
import { OnboardingCopy } from "./wiki-landing-page/parts/onboarding-copy";
import { OnboardingPreview } from "./wiki-landing-page/parts/onboarding-preview";
import { OnboardingStepList } from "./wiki-landing-page/parts/onboarding-step-list";

export function WikiLandingPage() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [transitionDirection, setTransitionDirection] = useState<"forward" | "backward">("forward");
  const currentStep = onboardingSteps[currentIndex];
  const selectStep = (nextIndex: number) => {
    if (nextIndex === currentIndex) {
      return;
    }
    setTransitionDirection(nextIndex > currentIndex ? "forward" : "backward");
    setCurrentIndex(nextIndex);
  };

  return (
    <main className="wiki-landing-onboarding" id="main-content">
      <div className="wiki-landing-onboarding-wallpaper" aria-hidden="true" />

      <header className="wiki-landing-onboarding-menubar">
        <Link className="wiki-landing-onboarding-brand" href="/" aria-label="Lumiere Explorer, về trang đầu">
          <Image src="/lumiere-explorer-icon.png" alt="" width={25} height={25} priority />
          <strong>Lumiere Explorer</strong>
        </Link>
        <div className="wiki-landing-onboarding-menu-status">
          <span>Tiếng Việt</span>
          <span>Chủ nhật, 18 tháng 10</span>
        </div>
      </header>

      <section className="wiki-landing-onboarding-window" aria-labelledby="onboarding-title">
        <WindowTitlebar />

        <div className="wiki-landing-onboarding-main">
          <OnboardingStepList currentIndex={currentIndex} onSelect={selectStep} />

          <div className="wiki-landing-onboarding-panel">
            <OnboardingCopy
              currentStep={currentStep}
              currentIndex={currentIndex}
              transitionDirection={transitionDirection}
              onSelect={selectStep}
            />

            <OnboardingPreview
              currentStep={currentStep}
              currentIndex={currentIndex}
              transitionDirection={transitionDirection}
            />
          </div>
        </div>

        <footer className="wiki-landing-onboarding-footer">
          <span>Thiết lập / {String(currentIndex + 1).padStart(2, "0")} trên 05</span>
          <div className="wiki-landing-onboarding-progress" aria-hidden="true">
            {onboardingSteps.map((step, index) => (
              <span className={index <= currentIndex ? "is-active" : undefined} key={step.label} />
            ))}
          </div>
          <span>Không gian tri thức nội bộ</span>
        </footer>
      </section>

    </main>
  );
}

function WindowTitlebar() {
  return (
    <div className="wiki-landing-onboarding-titlebar">
      <span className="wiki-landing-onboarding-close" aria-hidden="true" />
      <div className="wiki-landing-onboarding-window-title">
        <Image src="/lumiere-explorer-icon.png" alt="" width={22} height={22} />
        <strong>Lumiere Explorer</strong>
        <span>Setup Assistant</span>
      </div>
      <span className="wiki-landing-onboarding-window-menu" aria-hidden="true">
        •••
      </span>
    </div>
  );
}
