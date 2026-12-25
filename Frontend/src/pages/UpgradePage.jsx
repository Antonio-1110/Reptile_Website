import "./UpgradePage.css";
import { useEffect, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { getAccountPlans, getCurrentProfile } from "../api/listingsApi";
import { getSellerApplication } from "../api/sellerApplicationApi";
import SellerApplicationForm from "./SellerApplicationForm";
import { errorText, toErrorState } from "../utils/errorState";
import BackLink from "../components/ui/BackLink";
import PageHero from "../components/ui/PageHero";
import { formatDate, formatPercent } from "../utils/auctionFormat";
import { SUPPORT_EMAIL } from "../constants/site";
import useFeature from "../hooks/useFeature";

// Plans in upgrade order, so anything after the current plan counts as an upgrade.
const PLAN_ORDER = ["hobbyist", "commercial", "commercial_paid"];
const PLAN_TONES = { hobbyist: "moss", commercial: "amber", commercial_paid: "teal" };

// The marketplace fee on auction sales comes from the API (a share such as "0.05"); 0 is advertised as free.
function auctionFeeText(t, language, rate) {
  if (!Number(rate)) return t("upgrade.features.auctionFeeFree");
  return t("upgrade.features.auctionFee", { percent: formatPercent(rate, language) });
}

// Paid plans are free while staff grant them by hand (there's no online checkout yet), so their
// monthly_price isn't shown until plans can be paid for.
function priceText(t, plan) {
  return t(Number(plan.monthly_price) ? "upgrade.price.freeForNow" : "upgrade.price.free");
}

function currentPlanId(profile) {
  if (profile.account_type !== "commercial") return "hobbyist";
  return profile.is_paid_account ? "commercial_paid" : "commercial";
}

// There's no online checkout yet: choosing a plan sends staff an application, and they change the plan
// by hand in the admin.
export default function UpgradePage() {
  const { t, i18n } = useTranslation();
  const auctionsOn = useFeature("auctions");
  const [profile, setProfile] = useState(null);
  const [plans, setPlans] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [searchParams] = useSearchParams();
  const [chosenPlan, setChosenPlan] = useState(null);
  // Opening /upgrade?apply=commercial (as the "Sell on Reptilian" page does) starts that application
  // until the seller sends or cancels it.
  const [linkDismissed, setLinkDismissed] = useState(false);
  const wantedPlan = chosenPlan || (linkDismissed ? null : searchParams.get("apply"));
  const [application, setApplication] = useState(null);

  useEffect(() => {
    // The application only adds a status note, so the plans still show if it can't be loaded.
    Promise.all([getCurrentProfile(), getAccountPlans(), getSellerApplication().catch(() => null)])
      .then(([loadedProfile, loadedPlans, loadedApplication]) => {
        setProfile(loadedProfile);
        setPlans(loadedPlans);
        setApplication(loadedApplication);
      })
      .catch((error) => setLoadError(toErrorState(error, "upgrade.loadError")));
  }, []);

  const header = (
    <div className="upgrade-header">
      <BackLink to="/settings">{t("upgrade.back")}</BackLink>
      <PageHero
        title={t("upgrade.title")}
        lead={t(auctionsOn ? "upgrade.subtitle" : "upgrade.subtitleNoAuctions")}
        scene="shop"
        tone="amber"
      />
    </div>
  );

  if (!profile || !plans) {
    return (
      <div className="upgrade-page">
        {header}
        {loadError
          ? <p role="alert" className="upgrade-error">{errorText(t, loadError)}</p>
          : <p className="upgrade-loading">{t("upgrade.loading")}</p>}
      </div>
    );
  }

  const currentIndex = PLAN_ORDER.indexOf(currentPlanId(profile));
  const pending = application?.status === "pending";
  const declined = application?.status === "declined";
  const planName = (id) => t(`upgrade.plans.${id}.name`);
  // A plan asked for in the link only opens the form if it's still an upgrade and nothing is waiting.
  const formPlan = !pending && PLAN_ORDER.indexOf(wantedPlan) > currentIndex ? wantedPlan : null;

  return (
    <div className="upgrade-page">
      {header}

      {auctionsOn && profile.launch_offer_ends_at && (
        <p className="upgrade-launch-offer">
          {t("upgrade.launchOffer", {
            date: formatDate(new Date(profile.launch_offer_ends_at), i18n.language),
          })}
        </p>
      )}

      <div className="upgrade-plans">
        {plans.map((plan) => {
          const planIndex = PLAN_ORDER.indexOf(plan.id);
          const isCurrent = planIndex === currentIndex;
          const isUpgrade = planIndex > currentIndex;
          return (
            <section key={plan.id} className={`upgrade-plan${isCurrent ? " is-current" : ""}`} data-tone={PLAN_TONES[plan.id] ?? "moss"}>
              <div className="upgrade-plan-head">
              <div className="upgrade-plan-top">
                <h2 className="upgrade-plan-name">{t(`upgrade.plans.${plan.id}.name`)}</h2>
                {isCurrent && <span className="upgrade-plan-badge">{t("upgrade.current")}</span>}
              </div>
              <p className="upgrade-plan-price">{priceText(t, plan)}</p>
              </div>
              <p className="upgrade-plan-description">
                {/* Plans whose description mentions auctions have a version without them. */}
                {t(auctionsOn ? `upgrade.plans.${plan.id}.description` : [`upgrade.plans.${plan.id}.descriptionNoAuctions`, `upgrade.plans.${plan.id}.description`])}
              </p>
              <ul className="upgrade-plan-features">
                <li>{t("upgrade.features.listings", { count: plan.max_post_count })}</li>
                <li>{t("upgrade.features.photos", { count: plan.max_images_per_post })}</li>
                {/* A feature the plan lacks gets a dash, not the tick the included ones have. */}
                    {auctionsOn && <li className={plan.can_start_auction ? undefined : "is-missing"}>{t(plan.can_start_auction ? "upgrade.features.auctions" : "upgrade.features.noAuctions")}</li>}
                {auctionsOn && plan.can_start_auction && <li>{auctionFeeText(t, i18n.language, plan.auction_fee_rate)}</li>}
              </ul>
              {isUpgrade && !pending && (
                <button type="button" className="upgrade-plan-choose" onClick={() => setChosenPlan(plan.id)}>
                  {t("upgrade.choose")}
                </button>
              )}
            </section>
          );
        })}
      </div>

      {pending && (
        <div role="status" className="seller-application-status">
          <p className="seller-application-status-title">{t("sellerApplication.pendingTitle")}</p>
          <p>
            {t("sellerApplication.pendingBody", {
              plan: planName(application.plan),
              date: formatDate(new Date(application.created_at), i18n.language),
            })}
          </p>
        </div>
      )}

      {declined && !formPlan && (
        <div className="seller-application-status is-declined">
          <p className="seller-application-status-title">{t("sellerApplication.declinedTitle")}</p>
          {application.decline_reason && <p>{t("sellerApplication.declinedReason", { reason: application.decline_reason })}</p>}
          <p>{t("sellerApplication.declinedAgain")}</p>
        </div>
      )}

      {formPlan && (
        <SellerApplicationForm
          key={formPlan}
          plan={formPlan}
          planName={planName(formPlan)}
          onSubmitted={(submitted) => {
            setApplication(submitted);
            setChosenPlan(null);
            setLinkDismissed(true);
          }}
          onCancel={() => {
            setChosenPlan(null);
            setLinkDismissed(true);
          }}
        />
      )}

      <p className="seller-application-questions">
        <Trans
          i18nKey="sellerApplication.questions"
          values={{ email: SUPPORT_EMAIL }}
          components={{ email: <a href={`mailto:${SUPPORT_EMAIL}`} /> }}
        />
      </p>
    </div>
  );
}
