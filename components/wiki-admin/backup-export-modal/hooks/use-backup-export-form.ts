import { useEffect, useMemo, useState } from "react";

import { BACKUP_PASSWORD_MIN_LENGTH } from "@/lib/wiki-validation";
import type { WikiApiData } from "@/lib/wiki-types";
import { BACKUP_CONTENT_PAGE_SIZE } from "../constants";
import { buildBackupContentRows } from "../lib/build-backup-content-rows";
import { removeBackupExtension } from "../lib/remove-backup-extension";

type UseBackupExportFormOptions = {
  data: WikiApiData;
  onClose: () => void;
  onExport: (fileName: string, password: string | undefined) => Promise<boolean>;
};

/** The two-step export dialog: reviewing the contents, then naming and protecting the file. */
export function useBackupExportForm({ data, onClose, onExport }: UseBackupExportFormOptions) {
  const [step, setStep] = useState<"contents" | "details">("contents");
  const [backupName, setBackupName] = useState("Lumiere Explorer");
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const contentRows = useMemo(() => buildBackupContentRows(data), [data]);
  const [visibleRowCount, setVisibleRowCount] = useState(BACKUP_CONTENT_PAGE_SIZE);
  const contentCount = data.categories.length + data.flows.length + data.documents.length;
  const previewBaseName = removeBackupExtension(backupName) || "Lumiere Explorer";
  const previewFileName = `${previewBaseName}.tar.gz${usePassword ? ".enc" : ""}`;
  const visibleContentRows = contentRows.slice(0, visibleRowCount);

  useEffect(() => {
    setVisibleRowCount(BACKUP_CONTENT_PAGE_SIZE);
  }, [contentRows]);

  const goToDetails = () => {
    setError(null);
    setStep("details");
  };

  const executeExport = async () => {
    const normalizedName = removeBackupExtension(backupName);
    if (!normalizedName) {
      setError("Vui lòng nhập tên cho tệp bản sao lưu.");
      return;
    }
    if (usePassword) {
      if (password.length < BACKUP_PASSWORD_MIN_LENGTH) {
        setError(`Mật khẩu phải có ít nhất ${BACKUP_PASSWORD_MIN_LENGTH} ký tự.`);
        return;
      }
      if (password !== passwordConfirmation) {
        setError("Mật khẩu xác nhận không khớp.");
        return;
      }
    }
    setError(null);
    const completed = await onExport(normalizedName, usePassword ? password : undefined);
    if (completed) {
      setPassword("");
      setPasswordConfirmation("");
      onClose();
    }
  };

  return {
    step,
    setStep,
    backupName,
    setBackupName,
    usePassword,
    setUsePassword,
    password,
    setPassword,
    passwordConfirmation,
    setPasswordConfirmation,
    error,
    setError,
    contentRows,
    visibleRowCount,
    setVisibleRowCount,
    contentCount,
    previewFileName,
    visibleContentRows,
    goToDetails,
    executeExport,
  };
}

export type BackupExportForm = ReturnType<typeof useBackupExportForm>;
