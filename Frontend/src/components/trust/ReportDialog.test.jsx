import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ReportDialog from './ReportDialog';

describe('ReportDialog', () => {
  it('needs a reason, then sends it with the details', async () => {
    const onSubmit = vi.fn(() => Promise.resolve());
    render(<ReportDialog title="Report this listing" onSubmit={onSubmit} onClose={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a reason.');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: 'Protected or illegal species' }));
    fireEvent.change(screen.getByLabelText(/Anything that helps/), { target: { value: ' No permit ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(onSubmit).toHaveBeenCalledWith({ reason: 'protected_species', details: 'No permit' });
  });

  it('keeps the server error in the dialog and closes on Escape', async () => {
    const onClose = vi.fn();
    render(<ReportDialog title="Report" onSubmit={() => Promise.reject(new Error('Too many reports.'))} onClose={onClose} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Scam or fraud' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many reports.');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
