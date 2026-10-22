import type { Metadata } from "next";

import { WikiWorkspace } from "@/components/wiki-workspace";

export const metadata: Metadata = {
  title: "Cài đặt | Lumiere Explorer",
  description: "Quản lý người dùng, sao lưu và khôi phục không gian làm việc của Lumiere Explorer.",
};

export default function ProfilePage() {
  return <WikiWorkspace mode="profile" />;
}
