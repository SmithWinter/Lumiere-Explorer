"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  Check,
  FilePdf,
  FolderOpen,
  ImageSquare,
  LockKey,
  MapTrifold,
  MagnifyingGlass,
  Monitor,
} from "@phosphor-icons/react";

const guideHref = "/docs/lumiere-explorer-guide.pdf";

const onboardingSteps = [
  {
    label: "Chào mừng",
    kicker: "01 / Welcome",
    title: "Chào mừng đến với wiki.",
    copy: "Một không gian làm việc lấy cảm hứng từ macOS để đội ngũ mở, sắp xếp và quay lại tài liệu.",
    points: ["Kho tài liệu theo Folder", "Trình đọc file riêng", "Tìm kiếm từ Finder"],
    icon: <Monitor size={18} weight="duotone" aria-hidden="true" />,
    preview: "image",
    image: "/setup-assistant-welcome.png",
    imageAlt: "Minh hoạ không gian tri thức Lumiere Explorer với Folder, tài liệu và sơ đồ Blueprint",
    caption: "Chào mừng đến với wiki của đội ngũ.",
  },
  {
    label: "Finder",
    kicker: "02 / Finder",
    title: "Duyệt kho như một Finder.",
    copy: "Đi theo breadcrumb, mở Folder và giữ đúng ngữ cảnh của từng tệp thay vì tìm trong một danh sách phẳng.",
    points: ["Chỉ hiển thị cấp hiện tại", "Tìm theo tên tệp", "Back và Forward theo lịch sử"],
    icon: <FolderOpen size={18} weight="duotone" aria-hidden="true" />,
    preview: "image",
    image: "/setup-assistant-folder.png",
    imageAlt: "Finder của Lumiere Explorer đang hiển thị các File PDF trong Folder",
    caption: "Folder là nơi bắt đầu của mọi đường dẫn.",
  },
  {
    label: "Trình đọc",
    kicker: "03 / Preview",
    title: "Mở tài liệu trong Preview.",
    copy: "PDF, hình ảnh và Archify có cửa sổ đọc riêng. Đóng lại, bạn trở về đúng cửa sổ Finder đang mở.",
    points: ["Cửa sổ độc lập", "Zoom và đọc nội dung", "Giữ cửa sổ Preview trong Dock"],
    icon: <BookOpenText size={18} weight="duotone" aria-hidden="true" />,
    preview: "image",
    image: "/setup-assistant-reader.png",
    imageAlt: "Trình đọc Archify của Lumiere Explorer trong một cửa sổ riêng",
    caption: "Tài liệu ở trung tâm, cửa sổ làm việc vẫn nguyên trạng.",
  },
  {
    label: "Roadmap",
    kicker: "04 / Roadmap",
    title: "Lumiere Explorer sẽ đi đâu tiếp theo?",
    copy: "Từ kho tri thức nội bộ đến một bộ công cụ giúp đội ngũ theo dõi, kiểm tra và vận hành hệ thống mỗi ngày.",
    points: ["Đang có: Files, Folder và trình đọc", "Tiếp theo: theo dõi server và hạ tầng", "Định hướng: status website và công cụ vận hành"],
    icon: <MapTrifold size={18} weight="duotone" aria-hidden="true" />,
    preview: "roadmap",
    roadmapItems: [
      {
        state: "current",
        phase: "Đang có",
        title: "Kho tri thức đã sẵn sàng",
        copy: "Files, Folder, Archify, PDF, Markdown, tìm kiếm và trình đọc trong một workspace.",
      },
      {
        state: "next",
        phase: "Bước tiếp theo",
        title: "Theo dõi server & hạ tầng",
        copy: "Kiểm tra sức khỏe server, service, CPU, RAM, dung lượng và tín hiệu hoạt động của hệ thống.",
      },
      {
        state: "later",
        phase: "Định hướng",
        title: "Status website & công cụ vận hành",
        copy: "Theo dõi uptime, health check, lịch sử sự cố và bổ sung các công cụ hữu ích cho đội ngũ.",
      },
    ],
    caption: "Một lộ trình rõ ràng từ kho tài liệu hôm nay đến Wiki OS của đội ngũ.",
  },
  {
    label: "Bắt đầu",
    kicker: "05 / Ready",
    title: "Sẵn sàng mở Lumiere Explorer.",
    copy: "Đăng nhập bằng email công việc, rồi bắt đầu từ một Folder bất kỳ trong kho tri thức của đội ngũ.",
    points: ["Mở Explorer", "Đọc hướng dẫn tiếng Việt", "Bắt đầu từ tài liệu thật"],
    icon: <ImageSquare size={18} weight="duotone" aria-hidden="true" />,
    preview: "image",
    image: "/setup-assistant-login.png",
    imageAlt: "Màn hình đăng nhập Lumiere Explorer",
    caption: "Đăng nhập bằng email công việc để bắt đầu.",
  },
] as const;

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

export function WikiLandingPage() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [transitionDirection, setTransitionDirection] = useState<"forward" | "backward">("forward");
  const currentStep = onboardingSteps[currentIndex];
  const isLastStep = currentIndex === onboardingSteps.length - 1;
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
                      onClick={() => selectStep(index)}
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

          <div className="wiki-landing-onboarding-panel">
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
                  onClick={() => selectStep(Math.max(0, currentIndex - 1))}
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
                    onClick={() => selectStep(Math.min(onboardingSteps.length - 1, currentIndex + 1))}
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

            <figure
              className={`wiki-landing-onboarding-preview is-step-${transitionDirection}${currentStep.preview === "roadmap" ? " is-roadmap" : ""}`}
              key={`preview-${currentStep.label}`}
            >
              {currentStep.preview === "roadmap" ? (
                <div className="wiki-landing-onboarding-roadmap" aria-label="Lộ trình của Lumiere Explorer">
                  <div className="wiki-landing-onboarding-roadmap-header">
                    <span>LUMIERE EXPLORER / ROADMAP</span>
                    <span>2026 →</span>
                  </div>
                  <ol className="wiki-landing-onboarding-roadmap-list">
                    {currentStep.roadmapItems.map((item, index) => (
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
