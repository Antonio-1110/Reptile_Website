import { authFetch } from "./authApi";

// Phone verification by text message (needed to bid in auctions without a deposit).

// Texts a 6-digit code. Returns { phoneNumber (normalized, 09XXXXXXXX), expiresInMinutes }.
export async function sendPhoneCode(phoneNumber) {
  const result = await authFetch("/account/phone/send-code/", {
    method: "POST",
    body: JSON.stringify({ phone_number: phoneNumber }),
  });
  return { phoneNumber: result.phone_number, expiresInMinutes: result.expires_in_minutes };
}

// Checks the code. Returns the updated profile (backend field names, like getCurrentProfile).
export async function verifyPhoneCode(code) {
  return authFetch("/account/phone/verify/", { method: "POST", body: JSON.stringify({ code }) });
}
