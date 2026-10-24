import type { Metadata } from "next";

import { DocumentReader } from "@/components/document-reader";

type DocumentPageProps = {
  params: Promise<{ id: string }>;
};

export const metadata: Metadata = {
      title: "Tệp | Lumiere Explorer",
      description: "Đọc tệp PDF, Markdown và hình ảnh trong Lumiere Explorer.",
};

export default async function DocumentPage({ params }: DocumentPageProps) {
  const { id } = await params;
  return <DocumentReader documentId={id} />;
}
