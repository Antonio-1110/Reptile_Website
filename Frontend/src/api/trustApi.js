import { authFetch } from "./authApi";

// Blocking and reporting accounts (backend account/blocks.py).
export const getBlocks = () => authFetch("/account/blocks/", { method: "GET" });
export const blockAccount = (accountId) => authFetch("/account/blocks/", { method: "POST", body: JSON.stringify({ blocked: accountId }) });
export const unblockAccount = (blockId) => authFetch(`/account/blocks/${blockId}/`, { method: "DELETE" });
export const reportSeller = (sellerId, { reason, details }) => authFetch(`/sellers/${sellerId}/report/`, {
  method: "POST",
  body: JSON.stringify({ reason, details }),
});
