import { describe, expect, it } from 'vitest';
import { movesFor } from './repeatOrderMoves';

describe('movesFor', () => {
  it('lets only the seller answer a new request', () => {
    expect(movesFor({ status: 'requested', role: 'seller' })).toEqual(['accept', 'decline']);
    expect(movesFor({ status: 'requested', role: 'buyer' })).toEqual(['cancel']);
  });

  it('gives both sides the same buttons once running', () => {
    expect(movesFor({ status: 'active', role: 'buyer' })).toEqual(['skip', 'pause', 'cancel']);
    expect(movesFor({ status: 'paused', role: 'seller' })).toEqual(['resume', 'cancel']);
  });

  it('offers nothing on an ended order', () => {
    expect(movesFor({ status: 'cancelled', role: 'buyer' })).toEqual([]);
    expect(movesFor({ status: 'declined', role: 'seller' })).toEqual([]);
  });
});
