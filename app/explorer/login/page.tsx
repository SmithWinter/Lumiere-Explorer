import type { Metadata } from "next";

import { WikiWorkspace } from "@/components/wiki-workspace";

export const metadata: Metadata = {
  title: "Đăng nhập | Lumiere Explorer",
  description: "Đăng nhập vào không gian Lumiere Explorer.",
};

export default function ExplorerLoginPage() {
  return <WikiWorkspace mode="login" />;
}
