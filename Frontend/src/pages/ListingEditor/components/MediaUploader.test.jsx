import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/shrinkPhoto', () => ({
  // Stands in for the canvas resize jsdom can't do: every photo comes back at 1 MB.
  shrinkPhoto: vi.fn(async (file) => new File([new Uint8Array(1024 * 1024)], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' })),
}));

import MediaUploader from './MediaUploader';
import { shrinkPhoto } from '../../../utils/shrinkPhoto';

describe('MediaUploader', () => {
  afterEach(() => vi.clearAllMocks());

  it('shrinks a large phone photo before adding it, instead of refusing it', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    const onChange = vi.fn();
    const { container } = render(<MediaUploader files={[]} coverIndex={0} maxCount={3} onChange={onChange} onCoverChange={() => {}} />);
    const big = new File([new Uint8Array(9 * 1024 * 1024)], 'IMG_0001.HEIC.png', { type: 'image/png' });
    fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [big] } });

    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(shrinkPhoto).toHaveBeenCalledWith(big);
    const [[items]] = onChange.mock.calls;
    expect(items).toHaveLength(1);
    expect(items[0].file.type).toBe('image/jpeg');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
