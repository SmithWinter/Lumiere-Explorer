import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { UploadedFlowReader } from "@/components/uploaded-flow-reader";

type FlowPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ flow?: string }>;
};

export async function generateMetadata({ params, searchParams }: FlowPageProps): Promise<Metadata> {
  const { slug } = await params;
  const { flow: uploadedFlowId } = await searchParams;

  if (slug === "uploaded" && uploadedFlowId) {
    return {
      title: "Xem tệp | Lumiere Explorer",
      description: "Tệp đã tải lên và đường dẫn thư mục trong Lumiere Explorer.",
    };
  }

  return {
    title: "Không tìm thấy tệp | Lumiere Explorer",
  };
}

export default async function FlowPage({ params, searchParams }: FlowPageProps) {
  const { slug } = await params;
  const { flow: uploadedFlowId } = await searchParams;

  if (slug !== "uploaded" || !uploadedFlowId) {
    notFound();
  }

  return <UploadedFlowReader flowId={uploadedFlowId} />;
}
