import Image from "next/image";

import type { OnboardingStep } from "../lib/onboarding-steps";
import { OnboardingRoadmap } from "./onboarding-roadmap";

export function OnboardingPreview({
  currentStep,
  currentIndex,
  transitionDirection,
}: {
  currentStep: OnboardingStep;
  currentIndex: number;
  transitionDirection: "forward" | "backward";
}) {
  return (
    <figure
      className={`wiki-landing-onboarding-preview is-step-${transitionDirection}${currentStep.preview === "roadmap" ? " is-roadmap" : ""}`}
      key={`preview-${currentStep.label}`}
    >
      {currentStep.preview === "roadmap" ? (
        <OnboardingRoadmap items={currentStep.roadmapItems} />
      ) : (
        <div className="wiki-landing-onboarding-preview-window">
          <div className="wiki-landing-onboarding-preview-bar" aria-hidden="true">
            <span />
            <span>Lumiere Explorer / {currentStep.label}</span>
            <span>•••</span>
          </div>
          <Image
            key={currentStep.label}
            src={currentStep.image}
            alt={currentStep.imageAlt}
            width={1600}
            height={900}
            sizes="(max-width: 800px) 100vw, 48vw"
            priority={currentIndex === 0}
          />
        </div>
      )}
      <figcaption>{currentStep.caption}</figcaption>
    </figure>
  );
}
