import { useCallback, useEffect, useRef, useState } from "react";

import { forgetUpload, releaseUpload, uploadResumable, type UploadKind, type UploadProgress } from "@/lib/wiki-upload";

export type UploadTransfer = { fileName: string; progress: UploadProgress };

type UploadEntry = {
  file: File;
  kind: UploadKind;
  controller: AbortController;
  /** Resolves with the upload id once every byte is on the server. */
  promise: Promise<string>;
  uploadId: string | null;
  /** Set after the server rejected an operation on the upload: the next use re-checks it with the server. */
  stale: boolean;
};

/**
 * Owns the one upload the dialog has in flight or finished-but-unused. A new file, a cancel or
 * closing the dialog aborts a running transfer and releases a finished one that nothing consumed.
 */
export function useResumableUpload() {
  const [transfer, setTransfer] = useState<UploadTransfer | null>(null);
  const entryRef = useRef<UploadEntry | null>(null);
  const cleanupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const discardUpload = useCallback(() => {
    const entry = entryRef.current;
    if (!entry) {
      return;
    }
    entryRef.current = null;
    setTransfer(null);
    if (entry.uploadId) {
      void releaseUpload(entry.uploadId);
    } else {
      // The upload releases its own server-side session when it is aborted.
      entry.controller.abort();
    }
  }, []);

  const ensureUploaded = useCallback((file: File, kind: UploadKind): Promise<string> => {
    const current = entryRef.current;
    if (current && current.file === file && current.kind === kind && !current.controller.signal.aborted) {
      if (!current.stale) {
        return current.promise;
      }
      // The same file is uploaded again: the resume check finds the session still complete, or starts a new one.
      entryRef.current = null;
    } else {
      discardUpload();
    }

    const controller = new AbortController();
    const entry: UploadEntry = { file, kind, controller, promise: Promise.resolve(""), uploadId: null, stale: false };
    entry.promise = uploadResumable(file, {
      kind,
      signal: controller.signal,
      onProgress: (progress) => {
        if (entryRef.current === entry) {
          setTransfer({ fileName: file.name, progress });
        }
      },
    }).then(({ uploadId }) => {
      entry.uploadId = uploadId;
      if (entryRef.current === entry) {
        setTransfer(null);
      }
      return uploadId;
    }, (error: unknown) => {
      if (entryRef.current === entry) {
        entryRef.current = null;
        setTransfer(null);
      }
      throw error;
    });
    entryRef.current = entry;
    return entry.promise;
  }, [discardUpload]);

  /** The server refused to use the upload (or its content): re-verify it before the next attempt. */
  const markUploadStale = useCallback(() => {
    if (entryRef.current) {
      entryRef.current.stale = true;
    }
  }, []);

  /** The server judged the file itself invalid and already dropped the upload: nothing is left to release. */
  const markUploadRejected = useCallback(() => {
    const entry = entryRef.current;
    entryRef.current = null;
    setTransfer(null);
    if (entry?.uploadId) {
      forgetUpload(entry.uploadId);
    }
  }, []);

  /** An operation took the upload over; it is no longer ours to release. */
  const markUploadConsumed = useCallback(() => {
    const entry = entryRef.current;
    entryRef.current = null;
    setTransfer(null);
    if (entry?.uploadId) {
      forgetUpload(entry.uploadId);
    }
  }, []);

  // Closing the dialog drops the upload. The drop waits a tick so that React's development-only
  // unmount/remount pass keeps the transfer the dialog started when it opened.
  useEffect(() => {
    if (cleanupTimerRef.current !== null) {
      clearTimeout(cleanupTimerRef.current);
      cleanupTimerRef.current = null;
    }
    return () => {
      cleanupTimerRef.current = setTimeout(() => {
        cleanupTimerRef.current = null;
        discardUpload();
      }, 0);
    };
  }, [discardUpload]);

  return { transfer, ensureUploaded, discardUpload, markUploadStale, markUploadRejected, markUploadConsumed };
}
