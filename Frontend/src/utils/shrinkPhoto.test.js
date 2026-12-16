import { afterEach, describe, expect, it, vi } from 'vitest';
import { shrinkPhoto } from './shrinkPhoto';

describe('shrinkPhoto', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns the original when the browser cannot decode images here', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    expect(await shrinkPhoto(file)).toBe(file);
  });

  it('leaves files that are not images alone', async () => {
    const file = new File(['x'], 'a.txt', { type: 'text/plain' });
    expect(await shrinkPhoto(file)).toBe(file);
  });

  it('scales a large photo down to a JPEG no wider than the limit', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 4000, height: 3000, close }));
    const drawImage = vi.fn();
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage }), toBlob: (done) => done(new Blob(['small'], { type: 'image/jpeg' })) };
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => (tag === 'canvas' ? canvas : createElement(tag)));
    const big = new File(['x'.repeat(5000)], 'IMG_1.HEIC.png', { type: 'image/png' });

    const result = await shrinkPhoto(big);

    expect(canvas.width).toBe(1600);
    expect(canvas.height).toBe(1200);
    expect(result.type).toBe('image/jpeg');
    expect(result.name).toBe('IMG_1.HEIC.jpg');
    expect(close).toHaveBeenCalled();
  });

  it('keeps the original if re-encoding would not make it smaller', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 4000, height: 3000 }));
    const canvas = { getContext: () => ({ drawImage() {} }), toBlob: (done) => done(new Blob(['x'.repeat(100)])) };
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => (tag === 'canvas' ? canvas : createElement(tag)));
    const file = new File(['x'.repeat(10)], 'a.jpg', { type: 'image/jpeg' });

    expect(await shrinkPhoto(file)).toBe(file);
  });
});
