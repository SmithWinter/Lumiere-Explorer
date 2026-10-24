import type { WikiApiData } from "@/lib/wiki-types";

export type BackupExportModalProps = {
  data: WikiApiData;
  workspaceBusy: boolean;
  onClose: () => void;
  onExport: (fileName: string, password: string | undefined) => Promise<boolean>;
  page?: boolean;
};

export type BackupContentRow = {
  id: string;
  kind: "workspace" | "category" | "flow" | "document";
  label: string;
  detail: string;
  depth: number;
};
