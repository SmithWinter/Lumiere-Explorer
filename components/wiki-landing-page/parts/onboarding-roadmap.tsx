export type RoadmapItem = {
  state: "current" | "next" | "later";
  phase: string;
  title: string;
  copy: string;
};

export function OnboardingRoadmap({ items }: { items: readonly RoadmapItem[] }) {
  return (
      <div className="wiki-landing-onboarding-roadmap" aria-label="Lộ trình của Lumiere Explorer">
        <div className="wiki-landing-onboarding-roadmap-header">
          <span>LUMIERE EXPLORER / ROADMAP</span>
          <span>2026 →</span>
        </div>
        <ol className="wiki-landing-onboarding-roadmap-list">
          {items.map((item, index) => (
            <li className={`wiki-landing-onboarding-roadmap-item is-${item.state}`} key={item.title}>
              <span className="wiki-landing-onboarding-roadmap-node" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="wiki-landing-onboarding-roadmap-content">
                <div className="wiki-landing-onboarding-roadmap-meta">
                  <span>{item.phase}</span>
                  <span>{item.state === "current" ? "Đang dùng" : item.state === "next" ? "Tiếp theo" : "Về sau"}</span>
                </div>
                <h2>{item.title}</h2>
                <p>{item.copy}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="wiki-landing-onboarding-roadmap-footer">
          <span aria-hidden="true" />
          Lộ trình có thể thay đổi theo nhu cầu của đội ngũ.
        </div>
      </div>
  );
}
