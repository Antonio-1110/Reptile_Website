import { authFetch } from "./authApi";

// The upgrade page names plans as /account/plans/ does; applications use the account's plan names.
const APPLICATION_PLANS = { commercial: "commercial", commercial_paid: "pro" };
const PAGE_PLANS = { commercial: "commercial", pro: "commercial_paid" };

function normalizeApplication(application) {
  return application && { ...application, plan: PAGE_PLANS[application.plan] || application.plan };
}

// The signed-in account's latest application for a seller plan, or null if it never applied.
export async function getSellerApplication() {
  try {
    return normalizeApplication(await authFetch("/account/seller-application/", { method: "GET" }));
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

// `plan` is an upgrade page plan id (commercial, commercial_paid). Staff review it in the admin.
export async function submitSellerApplication({ plan, shopName, animals, links }) {
  const application = await authFetch("/account/seller-application/", {
    method: "POST",
    body: JSON.stringify({ plan: APPLICATION_PLANS[plan], shop_name: shopName, animals, links }),
  });
  return normalizeApplication(application);
}
