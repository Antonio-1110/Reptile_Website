import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PhoneVerificationSection from './PhoneVerificationSection';
import { sendPhoneCode, verifyPhoneCode } from '../../api/phoneApi';

vi.mock('../../api/phoneApi', () => ({
  sendPhoneCode: vi.fn(),
  verifyPhoneCode: vi.fn(),
}));

const profile = (fields = {}) => ({
  phone_number: '', phone_verified: false, bidding_strikes: 0, bidding_strike_limit: 2, ...fields,
});

describe('PhoneVerificationSection', () => {
  it('texts a code, then verifies it', async () => {
    sendPhoneCode.mockResolvedValue({ phoneNumber: '0912345678', expiresInMinutes: 10 });
    verifyPhoneCode.mockResolvedValue(profile({ phone_number: '0912345678', phone_verified: true }));
    const onVerified = vi.fn();
    render(<PhoneVerificationSection profile={profile()} onVerified={onVerified} />);

    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '0912 345 678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText('We texted a code to 0912345678. It expires in 10 minutes.')).toBeInTheDocument();
    expect(sendPhoneCode).toHaveBeenCalledWith('0912 345 678');

    const codeInput = screen.getByLabelText('6-digit code');
    fireEvent.change(codeInput, { target: { value: '12a3456' } });
    expect(codeInput).toHaveValue('123456');
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(verifyPhoneCode).toHaveBeenCalledWith('123456'));
    expect(onVerified).toHaveBeenCalledWith(expect.objectContaining({ phone_verified: true }));
    expect(screen.getByText('Phone number verified.')).toBeInTheDocument();
  });

  it('pressing Enter runs the step instead of submitting the settings form', async () => {
    sendPhoneCode.mockResolvedValue({ phoneNumber: '0912345678', expiresInMinutes: 10 });
    const onSubmit = vi.fn((event) => event.preventDefault());
    render(<form onSubmit={onSubmit}><PhoneVerificationSection profile={profile({ phone_number: '0912345678' })} onVerified={vi.fn()} /></form>);
    fireEvent.keyDown(screen.getByLabelText(/Mobile number/), { key: 'Enter' });
    await waitFor(() => expect(sendPhoneCode).toHaveBeenCalled());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows the server's reason when a code can't be sent", async () => {
    const error = new Error('Please fix the highlighted fields.');
    error.fields = { phone_number: ['This number is already verified on another account.'] };
    sendPhoneCode.mockRejectedValue(error);
    render(<PhoneVerificationSection profile={profile({ phone_number: '0912345678' })} onVerified={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This number is already verified on another account.');
  });

  it('shows a verified number and any strikes', () => {
    render(<PhoneVerificationSection profile={profile({ phone_number: '0912345678', phone_verified: true, bidding_strikes: 1 })} onVerified={vi.fn()} />);
    expect(screen.getByText(/Verified: 0912345678/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send code' })).not.toBeInTheDocument();
    expect(screen.getByText(/Sellers reported 1 auction you won and didn't pay for. 2 reports stop you bidding./)).toBeInTheDocument();
  });
});
