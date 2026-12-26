import { useCallback, useEffect, useRef, useState } from 'react';

export type CopyState = 'idle' | 'copied' | 'failed';

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

/**
 * Copy-to-clipboard with a short "copied" confirmation. Tracks which key was
 * copied so lists with several copy buttons only confirm the one clicked.
 */
export function useCopyToClipboard(resetAfterMs = 2000): {
  copiedKey: string | null;
  failedKey: string | null;
  copy: (text: string, key: string) => Promise<void>;
} {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );

  const copy = useCallback(
    async (text: string, key: string) => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      let ok = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
          ok = true;
        }
      } catch {
        ok = false;
      }
      if (!ok) ok = legacyCopy(text);

      if (ok) {
        setCopiedKey(key);
        setFailedKey(null);
      } else {
        setCopiedKey(null);
        setFailedKey(key);
      }
      timerRef.current = setTimeout(() => {
        setCopiedKey(null);
        setFailedKey(null);
        timerRef.current = null;
      }, resetAfterMs);
    },
    [resetAfterMs],
  );

  return { copiedKey, failedKey, copy };
}
