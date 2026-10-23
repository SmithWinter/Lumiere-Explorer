import Image from "next/image";

export function WindowTitlebar() {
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
