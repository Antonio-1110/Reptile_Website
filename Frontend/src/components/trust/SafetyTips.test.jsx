import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import SafetyTips from './SafetyTips';

const openTips = () => {
  render(<SafetyTips />);
  const button = screen.getByRole('button', { name: 'Safety tips for buying animals' });
  button.focus();
  fireEvent.click(button);
  return button;
};

describe('SafetyTips', () => {
  it('opens the tips in a small box, with the warning about bank-transfer deposits', () => {
    render(<SafetyTips />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Safety tips for buying animals' }));
    expect(screen.getByRole('dialog', { name: 'Safety tips for buying animals' })).toHaveTextContent(/Never pay a deposit by bank transfer/);
  });

  it('closes on Escape and gives focus back to the button', () => {
    const button = openTips();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('closes from its own button, a second press, or a press elsewhere', () => {
    const button = openTips();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(button);
    fireEvent.pointerDown(button);
    fireEvent.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
