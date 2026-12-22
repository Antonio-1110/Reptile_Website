import { authFetch } from "./authApi";
import { getLocationKey } from "../constants/locations";

// Auction reads go through authFetch too: it only attaches a token when there is one, and signed-in
// viewers get their own deposit (`my_deposit`) and `is_seller` back.
const get = (path) => authFetch(path, { method: "GET" });
const post = (path, payload) => authFetch(path, {
  method: "POST",
  ...(payload ? { body: JSON.stringify(payload) } : {}),
});

function normalizeDeposit(deposit) {
  if (!deposit) return null;
  return { id: deposit.id, amount: deposit.amount, currency: deposit.currency, status: deposit.status };
}

function normalizePurchase(purchase) {
  if (!purchase) return null;
  return { id: purchase.id, amount: purchase.amount, currency: purchase.currency, status: purchase.status };
}

function normalizeAuction(item) {
  const listing = item.listing || {};
  return {
    id: item.id,
    status: item.status,
    sellerName: item.seller?.display_name,
    isSeller: Boolean(item.is_seller),
    listing: {
      id: listing.id,
      category: listing.category,
      title: listing.title,
      image: listing.image || "",
      location: getLocationKey(listing.location) || listing.location,
      species: listing.species_name,
      sex: listing.sex,
      lifeStage: listing.life_stage,
      genes: listing.genes || [],
    },
    currency: item.currency,
    startingPrice: item.starting_price,
    minIncrement: item.min_increment,
    // "direct": no deposit, the winner pays the seller; "platform": deposits, everything paid through us.
    paymentMode: item.payment_mode || "platform",
    depositAmount: item.deposit_amount,
    startsAt: new Date(item.starts_at),
    endsAt: new Date(item.ends_at),
    bidCount: item.bid_count,
    currentPrice: item.current_price,
    minimumNextBid: item.minimum_next_bid,
    winningBidAmount: item.winning_bid_amount,
    // Buy now: the seller's optional fixed price, paid in full up front; the first payment wins.
    buyNowPrice: item.buy_now_price,
    buyNowAvailable: Boolean(item.buy_now_available),
    pendingBuyNowCount: item.pending_buy_now_count || 0,
    soldVia: item.sold_via, // "bid", "buy_now" or null
    soldPrice: item.sold_price,
    // It sold, but the sale then fell through (winner didn't pay, runner-up declined, …): unsold again.
    saleFellThrough: Boolean(item.sale_fell_through),
    myDeposit: normalizeDeposit(item.my_deposit),
    myPurchase: normalizePurchase(item.my_purchase),
    // Anti-sniping: a bid this close to the end pushes the end time back (0 = off).
    extendWindowMinutes: item.extend_window_minutes || 0,
    extendByMinutes: item.extend_by_minutes || 0,
    // Reserve: bidders only learn whether there is one and if it's met; the seller also gets the price.
    hasReserve: Boolean(item.has_reserve),
    reserveMet: item.reserve_met ?? null,
    reservePrice: item.reserve_price ?? null,
    // The viewer's own maximum bid (the site bids for them up to it); nobody else's is ever sent.
    myMaxBid: item.my_max_bid ?? null,
    isLeading: Boolean(item.is_leading),
    isWatching: Boolean(item.is_watching),
    watcherCount: item.watcher_count ?? null,
    relistedFrom: item.relisted_from ?? null,
  };
}

function normalizeBid(bid) {
  return { id: bid.id, amount: bid.amount, createdAt: new Date(bid.created_at), isMine: bid.is_mine, isAutomatic: Boolean(bid.is_automatic) };
}

// The "Live" tab lists running and upcoming auctions, soonest to end first; "Ended" shows the most recent first.
// "Ending soon" is the live auctions ending within a day; "Watching" is the viewer's watch list.
const TAB_QUERIES = {
  live: { status: "active", ordering: "ends_at" },
  endingSoon: { ending_within_hours: 24, ordering: "ends_at" },
  watching: { ordering: "ends_at" },
  ended: { status: "ended", ordering: "-ends_at" },
};

export async function getAuctionsPage({ tab = "live", page = 1 } = {}) {
  const params = new URLSearchParams({ ...TAB_QUERIES[tab], page });
  const payload = await get(`/auctions/${tab === "watching" ? "watching/" : ""}?${params}`);
  return {
    results: payload.results.map(normalizeAuction),
    count: payload.count,
    hasMore: Boolean(payload.next),
  };
}

export async function getAuction(id) {
  return normalizeAuction(await get(`/auctions/${id}/`));
}

export async function getAuctionBids(id, page = 1) {
  const payload = await get(`/auctions/${id}/bids/?page=${page}`);
  return { results: payload.results.map(normalizeBid), count: payload.count, hasMore: Boolean(payload.next) };
}

// A live-animal listing's most recent auction that wasn't cancelled (running, upcoming or ended),
// or null. A listing has at most one active auction, and it's always the newest.
export async function getLatestAuctionForListing(listingId, category = "live_animal") {
  const field = category === "equipment" ? "equipment_post" : "live_animal_post";
  const payload = await get(`/auctions/?${field}=${listingId}&ordering=-created_at`);
  const latest = payload.results.find((item) => item.status !== "cancelled");
  return latest ? normalizeAuction(latest) : null;
}

// Returns the deposit plus `payment`: whatever the payment gateway needs the frontend to do next
// (e.g. {checkout_url} or a {redirect_form} to post); empty when the deposit is already paid.
export async function payDeposit(id) {
  const result = await post(`/auctions/${id}/deposit/`);
  return { deposit: normalizeDeposit(result), payment: result.payment || {} };
}

// `maxAmount` (optional) lets the site bid for the viewer up to it. Resolves to the bid and the auction
// as it stands after any automatic answers, so the page can say at once if someone's maximum beat it.
export async function placeBid(id, amount, maxAmount = "") {
  const result = await post(`/auctions/${id}/bids/`, {
    amount: String(amount),
    ...(maxAmount !== "" && maxAmount != null ? { max_amount: String(maxAmount) } : {}),
  });
  return { bid: normalizeBid(result), auction: result.auction ? normalizeAuction(result.auction) : null };
}

export async function setWatching(id, watching) {
  return normalizeAuction(await authFetch(`/auctions/${id}/watch/`, { method: watching ? "POST" : "DELETE" }));
}

// Run an unsold auction again with the same prices and length.
export async function relistAuction(id) {
  return normalizeAuction(await post(`/auctions/${id}/relist/`));
}

// How the signed-in seller's auctions have gone.
export async function getAuctionStats() {
  const stats = await get("/auctions/stats/");
  return {
    active: stats.active,
    ended: stats.ended,
    sold: stats.sold,
    sellThrough: stats.sell_through,
    totalSold: stats.total_sold,
    averageOverStart: stats.average_over_start,
    watchers: stats.watchers,
  };
}

// Pay the buy-now price in full. Returns the purchase, `payment` (what the gateway needs the frontend
// to do next, e.g. {checkout_url}) and how many other buyers are paying at the same moment.
export async function startBuyNow(id) {
  const result = await post(`/auctions/${id}/buy-now/`);
  return { purchase: normalizePurchase(result), payment: result.payment || {}, competingBuyers: result.competing_buyers || 0 };
}

// --- Orders: what happens after a sale (pay the rest, hand over, confirm). Buyer and seller only. ---

const toDate = (value) => (value ? new Date(value) : null);

function normalizeOrder(item) {
  return {
    id: item.id,
    auctionId: item.auction,
    listing: item.listing, // { id, title, category }
    createdAt: toDate(item.created_at),
    role: item.role, // "buyer" or "seller": which side the viewer is on
    paymentMode: item.payment_mode || "platform",
    // Seller only: unpaid auction wins reported against the buyer (null for the buyer).
    buyerStrikes: item.buyer_strikes ?? null,
    source: item.source, // "bid", "buy_now" or "runner_up"
    status: item.status,
    price: item.price,
    currency: item.currency,
    depositAmount: item.deposit_amount,
    balance: item.balance,
    balanceStatus: item.balance_status,
    payout: item.payout,
    paymentDueAt: toDate(item.payment_due_at),
    handoverDueAt: toDate(item.handover_due_at),
    confirmDueAt: toDate(item.confirm_due_at),
    handoverNote: item.handover_note,
    problemReport: item.problem_report,
    runnerUpDecision: item.runner_up_decision,
    runnerUpAmount: item.runner_up_amount,
    // The other side's contact details, once the order has got far enough (null before that).
    counterpart: item.counterpart,
  };
}

// One page of the viewer's orders, newest first. role: "buyer", "seller" or "" (both).
export async function getMyOrdersPage({ role = "", page = 1 } = {}) {
  const params = new URLSearchParams({ page });
  if (role) params.set("role", role);
  const payload = await get(`/auctions/orders/?${params}`);
  return { results: payload.results.map(normalizeOrder), count: payload.count, hasMore: Boolean(payload.next) };
}

// The viewer's latest order for an auction (as buyer or seller), or null.
export async function getMyOrderForAuction(auctionId) {
  const payload = await get(`/auctions/orders/?auction=${auctionId}`);
  return payload.results.length ? normalizeOrder(payload.results[0]) : null;
}

const orderAction = (name) => async (id, payload) => normalizeOrder(await post(`/auctions/orders/${id}/${name}/`, payload));
// Pays what the buyer owes. Returns the order plus `payment`: what the gateway needs next (e.g. a form to
// post to the provider's card page), empty when nothing is needed.
export async function payOrder(id) {
  const result = await post(`/auctions/orders/${id}/pay/`);
  return { order: normalizeOrder(result), payment: result.payment || {} };
}
export const markHandedOver = (id, note) => orderAction("handed-over")(id, { note });
export const confirmReceived = orderAction("confirm");
export const reportProblem = (id, text) => orderAction("report-problem")(id, { text });
export const decideRunnerUp = (id, offer) => orderAction("runner-up")(id, { offer });
export const declineOffer = orderAction("decline");
// Direct auctions (the buyer pays the seller): the runner-up accepts with one tap; the seller settles it.
export const acceptOffer = orderAction("accept");
export const confirmPaymentReceived = orderAction("payment-received");
export const reportNonPayment = orderAction("report-non-payment");

// What the signed-in user still needs before bidding in a direct auction, and their new-bidder limits.
export async function getBiddingStatus() {
  const status = await get("/auctions/bidding-status/");
  return {
    lineLinked: Boolean(status.line_linked),
    phoneVerified: Boolean(status.phone_verified),
    strikes: status.strikes,
    strikeLimit: status.strike_limit,
    blocked: Boolean(status.blocked),
    completedPayments: status.completed_payments,
    paymentsRequired: status.payments_required,
    newBidder: Boolean(status.new_bidder),
    maxBid: status.max_bid,
    maxActiveAuctions: status.max_active_auctions,
    activeAuctions: status.active_auctions,
    paymentHours: status.payment_hours,
    currency: status.currency,
  };
}

// --- Selling at auction -------------------------------------------------------------------------

// The auction settings the start form explains: duration limits, deposit rate, bond. Enforced by the API.
export async function getAuctionRules() {
  const rules = await get("/auctions/rules/");
  return {
    currency: rules.currency,
    minDurationHours: rules.min_duration_hours,
    maxDurationDays: rules.max_duration_days,
    depositRate: Number(rules.deposit_rate),
    minDeposit: Number(rules.min_deposit),
    bondRequired: Boolean(rules.bond_required),
    bondAmount: rules.bond_amount,
    paymentMode: rules.payment_mode || "platform",
    paymentHours: rules.payment_hours,
  };
}

// { required, amount, currency, bond: {status, …} | null } for the signed-in seller.
export async function getSellerBond() {
  return get("/auctions/seller-bond/");
}

// Starts paying the seller bond; `payment` says what the gateway needs next (e.g. { checkout_url }).
export async function paySellerBond() {
  const result = await post("/auctions/seller-bond/");
  return { bond: { status: result.status, amount: result.amount, currency: result.currency }, payment: result.payment || {} };
}

// fields: { category, listingId, startingPrice, minIncrement, startsAt (Date|null), endsAt (Date), buyNowPrice, reservePrice }
export async function createAuction(fields) {
  const payload = {
    [fields.category === "equipment" ? "equipment_post" : "live_animal_post"]: fields.listingId,
    starting_price: String(fields.startingPrice),
    min_increment: String(fields.minIncrement),
    ends_at: fields.endsAt.toISOString(),
    ...(fields.startsAt ? { starts_at: fields.startsAt.toISOString() } : {}),
    ...(fields.buyNowPrice !== "" ? { buy_now_price: String(fields.buyNowPrice) } : {}),
    ...(fields.reservePrice ? { reserve_price: String(fields.reservePrice) } : {}),
  };
  return normalizeAuction(await post("/auctions/", payload));
}

// Every auction the signed-in user runs as a seller (all pages; sellers have few).
export async function getMyAuctions() {
  const auctions = [];
  for (let page = 1; ; page += 1) {
    const payload = await get(`/auctions/mine/?page=${page}`);
    auctions.push(...payload.results.map(normalizeAuction));
    if (!payload.next) return auctions;
  }
}

export async function cancelAuction(id) {
  return normalizeAuction(await post(`/auctions/${id}/cancel/`));
}
