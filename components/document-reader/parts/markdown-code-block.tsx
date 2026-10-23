import { Check, CopySimple } from "@phosphor-icons/react";
import { useState } from "react";

export function MarkdownCodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const copyCode = async () => {
    if (!navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="document-markdown-code-block">
      <div className="document-markdown-code-toolbar">
        <span>Code</span>
        <button type="button" onClick={() => void copyCode()} aria-label="Sao chép đoạn mã">
          {copied ? <Check size={15} aria-hidden="true" /> : <CopySimple size={15} aria-hidden="true" />}
          {copied ? "Đã sao chép" : "Sao chép"}
        </button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
}
