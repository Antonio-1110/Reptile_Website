import { beforeEach, describe, expect, it } from 'vitest';
import { readReferralCode, rememberReferralCode } from './referral';

describe('invite codes', () => {
  beforeEach(() => sessionStorage.clear());

  it('remembers a code from the invite link for the rest of the visit', () => {
    rememberReferralCode('?mode=register&ref=AbCd2345');
    expect(readReferralCode()).toBe('abcd2345');
  });

  it('ignores codes that cannot be real', () => {
    rememberReferralCode('?ref=<script>');
    expect(readReferralCode()).toBe('');
  });
});
