import type { Metadata } from "next";

import { WikiEntryBootloader } from "@/components/wiki-entry-bootloader";
import { WikiLandingPage } from "@/components/wiki-landing-page";

export const metadata: Metadata = {
  title: "Lumiere Explorer | Wiki OS",
  description: "Lumiere Explorer là một không gian kiểu macOS để đội ngũ mở, sắp xếp và đọc lại tài liệu nội bộ.",
};

export default function HomePage() {
  return (
    <WikiEntryBootloader>
      <WikiLandingPage />
    </WikiEntryBootloader>
  );
}
