/**
 * Local, user-initiated downloads (rules.md §10). Object URLs are revoked shortly
 * after the click and, at the latest, when the case is cleared.
 */
const REVOKE_AFTER_MS = 10_000;
const pending = new Map<string, ReturnType<typeof setTimeout>>();

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  pending.set(
    url,
    setTimeout(() => revoke(url), REVOKE_AFTER_MS),
  );
}

function revoke(url: string) {
  const timer = pending.get(url);
  if (timer !== undefined) clearTimeout(timer);
  pending.delete(url);
  URL.revokeObjectURL(url);
}

/** Revokes every export URL still held (called by Clear Case). */
export function revokePendingDownloads(): void {
  for (const url of [...pending.keys()]) revoke(url);
}

export const pendingDownloadCount = () => pending.size;
