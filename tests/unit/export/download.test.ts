import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  downloadBlob,
  pendingDownloadCount,
  revokePendingDownloads,
} from '../../../src/utils/download';

describe('downloadBlob', () => {
  let created: string[];
  let revoked: string[];
  beforeEach(() => {
    created = [];
    revoked = [];
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => {
      const url = `blob:local/${created.length}`;
      created.push(url);
      return url;
    });
    URL.revokeObjectURL = vi.fn((url: string) => revoked.push(url));
  });
  afterEach(() => {
    revokePendingDownloads();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('clicks a temporary anchor with the file name and removes it', () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    downloadBlob(new Blob(['x']), 'view.png');
    expect(click).toHaveBeenCalledTimes(1);
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe('view.png');
    expect(anchor.href).toBe('blob:local/0');
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it('revokes the object URL after a delay, or at once on Clear Case', () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    downloadBlob(new Blob(['a']), 'a.stl');
    downloadBlob(new Blob(['b']), 'b.stl');
    expect(pendingDownloadCount()).toBe(2);
    vi.advanceTimersByTime(10_000);
    expect(revoked).toEqual(['blob:local/0', 'blob:local/1']);
    expect(pendingDownloadCount()).toBe(0);

    downloadBlob(new Blob(['c']), 'c.stl');
    revokePendingDownloads();
    expect(revoked).toContain('blob:local/2');
    expect(pendingDownloadCount()).toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(revoked.filter((u) => u === 'blob:local/2')).toHaveLength(1);
  });
});
