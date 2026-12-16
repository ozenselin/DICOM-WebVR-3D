import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  availableSamples,
  loadBundledSample,
  sampleUrl,
} from '../../../src/features/dicom-import/bundledSamples';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('bundled samples', () => {
  it('offers only the catalogue samples present at build time', () => {
    expect(availableSamples([])).toEqual([]);
    expect(availableSamples(['CTA_HEAD_PHANTOM.zip', 'other.zip']).map((s) => s.fileName)).toEqual([
      'CTA_HEAD_PHANTOM.zip',
    ]);
    expect(
      availableSamples(['CT_CHEST_ABDOMEN_PHANTOM.zip', 'CTA_HEAD_PHANTOM.zip']).map(
        (s) => s.fileName,
      ),
    ).toEqual(['CTA_HEAD_PHANTOM.zip', 'CT_CHEST_ABDOMEN_PHANTOM.zip']);
  });

  it('builds same-origin URLs under the Vite base path', () => {
    const [head] = availableSamples(['CTA_HEAD_PHANTOM.zip']);
    expect(sampleUrl(head, '/')).toBe('/samples/CTA_HEAD_PHANTOM.zip');
    expect(sampleUrl(head, '/DICOM-WebVR-3D/')).toBe(
      '/DICOM-WebVR-3D/samples/CTA_HEAD_PHANTOM.zip',
    );
    expect(sampleUrl(head, '/repo')).toBe('/repo/samples/CTA_HEAD_PHANTOM.zip');
  });

  it('returns the response as a named ZIP File without sending credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: () => Promise.resolve(new Blob([new Uint8Array([0x50, 0x4b, 3, 4])])),
    });
    vi.stubGlobal('fetch', fetchMock);
    const [head] = availableSamples(['CTA_HEAD_PHANTOM.zip']);

    const file = await loadBundledSample(head);

    expect(file.name).toBe('CTA_HEAD_PHANTOM.zip');
    expect(file.type).toBe('application/zip');
    expect(file.size).toBe(4);
    expect(fetchMock).toHaveBeenCalledWith(
      '/samples/CTA_HEAD_PHANTOM.zip',
      expect.objectContaining({ credentials: 'omit' }),
    );
  });

  it('reports a failed response instead of importing it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const [head] = availableSamples(['CTA_HEAD_PHANTOM.zip']);
    await expect(loadBundledSample(head)).rejects.toThrow('HTTP 404');
  });
});
