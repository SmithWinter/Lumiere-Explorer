import { BookOpenText, FolderOpen, ImageSquare, MapTrifold, Monitor } from "@phosphor-icons/react";

export const guideHref = "/docs/lumiere-explorer-guide.pdf";

export const onboardingSteps = [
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
    points: ["Chỉ hiển thị cấp hiện tại", "Tìm theo tên, thư mục và nội dung", "Back và Forward theo lịch sử"],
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

export type OnboardingStep = (typeof onboardingSteps)[number];
