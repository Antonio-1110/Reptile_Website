import React, { useMemo } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import Header from "./components/layout/Header";
import HomePage from "./pages/HomePage";
import NotFoundPage from "./pages/NotFound/NotFoundPage";
import MarketplacePage from "./pages/MarketplacePage";
import ListingEditorPage from "./pages/ListingEditor/ListingEditorPage";
import AccountSettingsPage from "./pages/AccountSettingsPage";
import ListingDetailPage from "./pages/ListingDetail/ListingDetailPage";
import MyListingsPage from "./pages/MyListingsPage";
import ExpoLabelsPage from "./pages/ExpoLabels/ExpoLabelsPage";
import MyOrdersPage from "./pages/MyOrdersPage";
import InquiriesPage from "./pages/Inquiries/InquiriesPage";
import OffersPage from "./pages/Deals/OffersPage";
import DealPage from "./pages/Deals/DealPage";
import AlertsPage from "./pages/Alerts/AlertsPage";
import SellerProfilePage from "./pages/SellerProfilePage";
import SavedSearchesPage from "./pages/SavedSearchesPage";
import SavedListingsPage from "./pages/SavedListingsPage";
import AuctionsPage from "./pages/Auctions/AuctionsPage";
import StartAuctionPage from "./pages/Auctions/StartAuctionPage";
import AuctionRedirectPage from "./pages/Auctions/AuctionRedirectPage";
import SignInPage from "./pages/SignInPage";
import UpgradePage from "./pages/UpgradePage";
import SellOnReptilianPage from "./pages/SellOnReptilian/SellOnReptilianPage";
import ForgotPasswordPage from "./pages/AccountEmail/ForgotPasswordPage";
import ResetPasswordPage from "./pages/AccountEmail/ResetPasswordPage";
import VerifyEmailPage from "./pages/AccountEmail/VerifyEmailPage";
import EmailVerificationBanner from "./components/layout/EmailVerificationBanner";
import SiteBanner from "./components/layout/SiteBanner";
import Footer from "./components/layout/Footer";
import LegalPage from "./pages/Legal/LegalPage";
import ChooseUsernamePage from "./pages/ChooseUsername/ChooseUsernamePage";
import ChangePasswordPage from "./pages/ChangePassword/ChangePasswordPage";
import LineCallbackPage from "./pages/LineCallback/LineCallbackPage";
import QuickListingPage from "./pages/QuickListing/QuickListingPage";
import { isLoggedIn } from "./api/authApi";
// Pages most visitors never open are loaded on demand, so they don't grow the first download.
const PairingCalculatorPage = React.lazy(() => import("./pages/PairingCalculator/PairingCalculatorPage"));
const StaffPage = React.lazy(() => import("./pages/Staff/StaffPage"));
const WantedPage = React.lazy(() => import("./pages/Wanted/WantedPage"));
const ExplorePage = React.lazy(() => import("./pages/Explore/ExplorePage"));
const AccountPage = React.lazy(() => import("./pages/Account/AccountPage"));
const WantedDetailPage = React.lazy(() => import("./pages/Wanted/WantedDetailPage"));
const HatchesPage = React.lazy(() => import("./pages/Hatches/HatchesPage"));
const HatchPlanDetailPage = React.lazy(() => import("./pages/Hatches/HatchPlanDetailPage"));
const RehomingPage = React.lazy(() => import("./pages/Rehoming/RehomingPage"));
const SpeciesPage = React.lazy(() => import("./pages/Species/SpeciesPage"));
const ExposPage = React.lazy(() => import("./pages/Expos/ExposPage"));
const VetsPage = React.lazy(() => import("./pages/Vets/VetsPage"));
const FollowingPage = React.lazy(() => import("./pages/Following/FollowingPage"));
const ShopEditorPage = React.lazy(() => import("./pages/ShopEditor/ShopEditorPage"));
const MyPassportsPage = React.lazy(() => import("./pages/Passports/MyPassportsPage"));
const PassportPage = React.lazy(() => import("./pages/Passports/PassportPage"));
const PassportFormPage = React.lazy(() => import("./pages/Passports/PassportFormPage"));
const ClaimPassportPage = React.lazy(() => import("./pages/Passports/ClaimPassportPage"));
const SellerToolsPage = React.lazy(() => import("./pages/SellerTools/SellerToolsPage"));
const ComparePage = React.lazy(() => import("./pages/Compare/ComparePage"));
const QuizPage = React.lazy(() => import("./pages/Keeping/QuizPage"));
const MorphGalleryPage = React.lazy(() => import("./pages/Keeping/MorphGalleryPage"));
const MorphPage = React.lazy(() => import("./pages/Keeping/MorphPage"));
const LostFoundPage = React.lazy(() => import("./pages/LostFound/LostFoundPage"));
const LostFoundDetailPage = React.lazy(() => import("./pages/LostFound/LostFoundDetailPage"));
const BoardingPage = React.lazy(() => import("./pages/Boarding/BoardingPage"));
const BoardingOfferPage = React.lazy(() => import("./pages/Boarding/BoardingOfferPage"));
const FeedersPage = React.lazy(() => import("./pages/Feeders/FeedersPage"));
const RepeatOrdersPage = React.lazy(() => import("./pages/Feeders/RepeatOrdersPage"));
const ExpoPage = React.lazy(() => import("./pages/Expos/ExpoPage"));
import useFeature from "./hooks/useFeature";
import { buildMarketplaceUrl, readMarketplaceCategory, readMarketplaceSearch } from "./utils/marketplaceSearch";

// Sends a signed-out visitor to sign in, then back to the page (query included) they asked for.
// The backend enforces auth regardless; this just avoids showing a form they can't submit.
function RequireSignIn({ children }) {
  const location = useLocation();
  if (isLoggedIn()) return children;
  const next = location.pathname + location.search;
  return <Navigate to={`/signin?next=${encodeURIComponent(next)}`} state={{ signInRequired: true }} replace />;
}

// Pages of a feature staff have switched off (features app) go to the home page; nothing shows while
// the switches load, so a switched-on page isn't redirected away by mistake.
function RequireFeature({ name, children }) {
  const enabled = useFeature(name);
  if (enabled === undefined) return null;
  return enabled ? children : <Navigate to="/" replace />;
}

// Pages that read their query string only when they mount (the editor, the auction form, sign-in)
// start afresh when a link changes it, e.g. "Post listing" clicked while editing another listing.
function RemountOnQuery({ children }) {
  const { search } = useLocation();
  return <React.Fragment key={search}>{children}</React.Fragment>;
}

// Passport codes are capitals and digits (passports/models.py); keyed so moving between animals
// (a parent, an offspring) starts from a clean page.
function WithPassportCode({ render }) {
  const { code } = useParams();
  if (!/^[0-9A-Za-z]{6,12}$/.test(code)) return <NotFoundPage />;
  const upper = code.toUpperCase();
  return <React.Fragment key={upper}>{render(upper)}</React.Fragment>;
}

function ClaimPassportRoute() {
  const { token } = useParams();
  return <ClaimPassportPage key={token} token={token} />;
}

// Numeric ids only; anything else is a page we don't have.
// Keyed by id so moving between two listings (or sellers) starts from a clean page.
function WithNumericId({ render }) {
  const { id } = useParams();
  if (!/^\d+$/.test(id)) return <NotFoundPage />;
  return <React.Fragment key={id}>{render(Number(id))}</React.Fragment>;
}

// Short shop links: /@name opens that seller's shop page. Any other one-segment path is a page we
// don't have.
function ShopHandleRoute() {
  const { handle } = useParams();
  if (!handle.startsWith("@") || handle.length < 2) return <NotFoundPage />;
  const username = handle.slice(1);
  return <SellerProfilePage key={username.toLowerCase()} username={username} />;
}

function ShopShareRedirect() {
  const { username } = useParams();
  return <Navigate to={`/@${encodeURIComponent(username)}`} replace />;
}

function StartAuctionRoute() {
  const [params] = useSearchParams();
  return <StartAuctionPage listingId={Number(params.get("listing"))} category={params.get("category") === "equipment" ? "equipment" : "live_animal"} />;
}

function ListingEditorRoute() {
  const [params] = useSearchParams();
  return (
    <ListingEditorPage
      editId={params.get("edit")}
      editCategory={params.get("category")}
      copyId={params.get("copy")}
      startRehoming={params.get("rehoming") === "1"}
    />
  );
}

// Client-side navigation keeps the scroll position, so a new page starts at the top. Only the path
// counts: changing the marketplace search or category shouldn't jump the results.
function ScrollToTopOnPathChange() {
  const { pathname } = useLocation();
  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const onMarketplace = location.pathname === "/marketplace";
  const search = useMemo(() => readMarketplaceSearch(location.search), [location.search]);

  // On the marketplace a header search just updates the results (and the URL, without a new history
  // entry); anywhere else it navigates to the marketplace with the search applied.
  const handleHeaderSearch = (term, tags) => {
    // Searching from the marketplace keeps what's being browsed (animals or equipment).
    const category = onMarketplace ? readMarketplaceCategory(location.search) : "live_animal";
    navigate(buildMarketplaceUrl(term, tags, category), { replace: onMarketplace });
  };

  return (
    // Every page is drawn in the visitor's chosen look (index.css, theme/theme.js).
    <div className="paper-theme">
      <ScrollToTopOnPathChange />
      <Header
        // Remount when the committed search changes so the search box reflects it (e.g. after "Clear all filters").
        key={`${search.term}|${search.tags.map((tag) => tag.value).join(",")}`}
        searchTerm={search.term}
        onSearch={handleHeaderSearch}
        selectedSearchTags={search.tags}
      />
      <SiteBanner />
      {location.pathname !== "/verify-email" && <EmailVerificationBanner />}
      <div className="site-content">
      <React.Suspense fallback={<div aria-busy="true" />}>
      <Routes>
        <Route index element={<HomePage />} />
        <Route path="/posts/:id" element={<WithNumericId render={(id) => <ListingDetailPage listingId={id} />} />} />
        <Route path="/equipment/:id" element={<WithNumericId render={(id) => <ListingDetailPage listingId={id} category="equipment" />} />} />
        {/* Shared links (/s/…) are previews served by the backend in production (vercel.json); here they just open the listing. */}
        <Route path="/s/posts/:id" element={<WithNumericId render={(id) => <Navigate to={`/posts/${id}`} replace />} />} />
        <Route path="/s/equipment/:id" element={<WithNumericId render={(id) => <Navigate to={`/equipment/${id}`} replace />} />} />
        <Route path="/sellers/:id" element={<WithNumericId render={(id) => <SellerProfilePage sellerId={id} />} />} />
        <Route path="/auctions" element={<RequireFeature name="auctions"><AuctionsPage /></RequireFeature>} />
        <Route path="/auctions/new" element={<RequireFeature name="auctions"><RequireSignIn><RemountOnQuery><StartAuctionRoute /></RemountOnQuery></RequireSignIn></RequireFeature>} />
        <Route path="/auctions/:id" element={<WithNumericId render={(id) => <AuctionRedirectPage auctionId={id} />} />} />
        <Route path="/sell" element={<RequireSignIn><QuickListingPage /></RequireSignIn>} />
        <Route path="/postinput" element={<RequireSignIn><RemountOnQuery><ListingEditorRoute /></RemountOnQuery></RequireSignIn>} />
        <Route path="/signin" element={<RemountOnQuery><SignInPage /></RemountOnQuery>} />
        <Route path="/auth/line/callback" element={<LineCallbackPage />} />
        <Route path="/my-listings" element={<MyListingsPage />} />
        <Route path="/my-listings/labels" element={<RequireSignIn><ExpoLabelsPage /></RequireSignIn>} />
        <Route path="/orders" element={<RequireFeature name="auctions"><MyOrdersPage /></RequireFeature>} />
        <Route path="/inquiries" element={<InquiriesPage />} />
        <Route path="/offers" element={<OffersPage />} />
        <Route path="/deals/:id" element={<RequireSignIn><WithNumericId render={(id) => <DealPage key={id} dealId={id} />} /></RequireSignIn>} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/saved-searches" element={<SavedSearchesPage />} />
        <Route path="/saved" element={<SavedListingsPage />} />
        <Route path="/settings" element={<RequireSignIn><AccountSettingsPage /></RequireSignIn>} />
        <Route path="/upgrade" element={<RequireSignIn><UpgradePage /></RequireSignIn>} />
        <Route path="/sell-on-reptilian" element={<SellOnReptilianPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/choose-username" element={<RequireSignIn><ChooseUsernamePage /></RequireSignIn>} />
        <Route path="/settings/password" element={<RequireSignIn><ChangePasswordPage /></RequireSignIn>} />
        <Route path="/tools/pairing-calculator" element={<PairingCalculatorPage />} />
        <Route path="/staff/*" element={<StaffPage />} />
        <Route path="/wanted" element={<WantedPage />} />
        <Route path="/wanted/:id" element={<WithNumericId render={(id) => <WantedDetailPage key={id} adId={id} />} />} />
        <Route path="/hatches" element={<HatchesPage />} />
        <Route path="/hatches/:id" element={<WithNumericId render={(id) => <HatchPlanDetailPage key={id} planId={id} />} />} />
        <Route path="/rehoming" element={<RehomingPage />} />
        <Route path="/species/:id" element={<WithNumericId render={(id) => <SpeciesPage key={id} speciesId={id} />} />} />
        <Route path="/expos" element={<ExposPage />} />
        <Route path="/vets" element={<VetsPage />} />
        <Route path="/following" element={<RequireSignIn><FollowingPage /></RequireSignIn>} />
        <Route path="/passports" element={<RequireSignIn><MyPassportsPage /></RequireSignIn>} />
        <Route path="/passports/new" element={<RequireSignIn><RemountOnQuery><PassportFormPage /></RemountOnQuery></RequireSignIn>} />
        <Route path="/passports/clutch" element={<RequireSignIn><PassportFormPage mode="clutch" /></RequireSignIn>} />
        <Route path="/passports/claim/:token" element={<ClaimPassportRoute />} />
        <Route path="/passports/:code/edit" element={<RequireSignIn><WithPassportCode render={(code) => <PassportFormPage code={code} />} /></RequireSignIn>} />
        <Route path="/passports/:code" element={<WithPassportCode render={(code) => <PassportPage code={code} />} />} />
        <Route path="/privacy" element={<LegalPage doc="privacy" />} />
        <Route path="/terms" element={<LegalPage doc="terms" />} />
        <Route path="/my-shop" element={<RequireSignIn><ShopEditorPage /></RequireSignIn>} />
        <Route path="/seller-tools" element={<RequireSignIn><SellerToolsPage /></RequireSignIn>} />
        <Route path="/compare" element={<ComparePage />} />
        <Route path="/which-reptile" element={<QuizPage />} />
        <Route path="/morphs" element={<MorphGalleryPage />} />
        <Route path="/morphs/:id" element={<WithNumericId render={(id) => <MorphPage key={id} geneId={id} />} />} />
        <Route path="/lost-found" element={<LostFoundPage />} />
        <Route path="/lost-found/:id" element={<WithNumericId render={(id) => <LostFoundDetailPage key={id} postId={id} />} />} />
        <Route path="/boarding" element={<BoardingPage />} />
        <Route path="/boarding/:id" element={<WithNumericId render={(id) => <BoardingOfferPage key={id} offerId={id} />} />} />
        <Route path="/feeders" element={<FeedersPage />} />
        <Route path="/repeat-orders" element={<RequireSignIn><RepeatOrdersPage /></RequireSignIn>} />
        <Route path="/expos/:id" element={<WithNumericId render={(id) => <ExpoPage key={id} expoId={id} />} />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/account" element={<RequireSignIn><AccountPage /></RequireSignIn>} />
        {/* Shop link previews (/s/shops/…) are served by the backend in production; here they open the shop. */}
        <Route path="/s/shops/:username" element={<ShopShareRedirect />} />
        <Route path="/:handle" element={<ShopHandleRoute />} />
        <Route path="/marketplace" element={<MarketplacePage searchTerm={search.term} searchTags={search.tags} onClearSearch={() => handleHeaderSearch("", [])} />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </React.Suspense>
      </div>
      <Footer />
    </div>
  );
}
