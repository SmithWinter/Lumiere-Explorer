import type { Metadata } from "next";

import { WikiEntryBootloader } from "@/components/wiki-entry-bootloader";
import { WikiWorkspace } from "@/components/wiki-workspace";

export const metadata: Metadata = {
  title: "Lumiere Explorer | Không gian làm việc",
  description: "Duyệt, tìm kiếm và quản lý nội dung Archify trong Lumiere Explorer.",
};

export default function ExplorerPage() {
  return (
    <WikiEntryBootloader>
      <WikiWorkspace mode="explorer" />
    </WikiEntryBootloader>
  );
}
