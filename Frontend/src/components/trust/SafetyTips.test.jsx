import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import SafetyTips from './SafetyTips';

describe('SafetyTips', () => {
  it('folds the tips under a summary, warning first about bank-transfer deposits', () => {
    render(<SafetyTips />);
    expect(screen.getByText('Safety tips for buying animals').tagName).toBe('SUMMARY');
    expect(screen.getByText(/Never pay a deposit by bank transfer/)).toBeInTheDocument();
  });
});
