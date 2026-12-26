import "./SellOnReptilianPage.css";
import { useEffect, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";
import { getAccountPlans, isLoggedIn } from "../../api/listingsApi";
import { SUPPORT_EMAIL } from "../../constants/site";
import useFeature from "../../hooks/useFeature";
import PageHero from "../../components/ui/PageHero";
import ReptileArt from "../../components/art/ReptileArt";
import usePageMeta from "../../hooks/usePageMeta";

const WHY = [["findable", "chameleon", "teal"], ["allowed", "snake", "moss"], ["privacy", "turtle", "plum"], ["free", "gecko", "amber"]];
const PLAN_TONES = { hobbyist: "moss", commercial: "amber", commercial_paid: "teal" };
const STEPS = ["account", "apply", "list", "inquiries"];
const FAQ = ["cost", "business", "hobbyist", "contact"];

// The page to send a breeder to: why list here, the plans (limits read from the API, never typed in
// here), how applying works, and a way in whether or not they have an account yet.
export default function SellOnReptilianPage() {
  const { t } = useTranslation();
  const auctionsOn = useFeature("auctions");
  const signedIn = isLoggedIn();
  const [plans, setPlans] = useState(null);
  const [plansFailed, setPlansFailed] = useState(false);

  usePageMeta(t("sellOnReptilian.pageTitle"), t("sellOnReptilian.metaDescription"));

  useEffect(() => {
    getAccountPlans().then(setPlans).catch(() => setPlansFailed(true));
  }, []);

  const applyLink = "/upgrade?apply=commercial";

  return (
    <div className="sell-page">
      <div className="sell-inner sell-hero">
        <PageHero
          title={t("sellOnReptilian.heading")}
          lead={t("sellOnReptilian.intro")}
          scene="shop"
          tone="amber"
          actions={signedIn ? (
            <>
              <Link to={applyLink}>{t("sellOnReptilian.apply")}</Link>
              <Link to="/postinput">{t("sellOnReptilian.list")}</Link>
            </>
          ) : (
            <>
              <Link to="/signin?mode=register&next=/sell">{t("sellOnReptilian.register")}</Link>
              <Link to={applyLink}>{t("sellOnReptilian.apply")}</Link>
            </>
          )}
        />
      </div>

      <section className="sell-section" aria-labelledby="sell-why">
        <div className="sell-inner">
          <h2 id="sell-why">{t("sellOnReptilian.whyHeading")}</h2>
          <div className="sell-why-grid">
            {WHY.map(([key, art, tone]) => (
              <article key={key} className="sell-card">
                <span className="sell-card-art" data-tone={tone} aria-hidden="true"><ReptileArt kind={art} /></span>
                <h3>{t(`sellOnReptilian.why.${key}.title`)}</h3>
                <p>{t(`sellOnReptilian.why.${key}.body`)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="sell-section" aria-labelledby="sell-plans">
        <div className="sell-inner">
          <h2 id="sell-plans">{t("sellOnReptilian.plansHeading")}</h2>
          <p className="sell-section-intro">{t("sellOnReptilian.plansIntro")}</p>
          {!plans && (plansFailed
            ? <p role="alert" className="sell-plans-error">{t("sellOnReptilian.plansError")}</p>
            : <p className="sell-plans-loading">{t("sellOnReptilian.plansLoading")}</p>)}
          {plans && (
            <div className="sell-plans-grid">
              {plans.map((plan) => (
                <article key={plan.id} className="sell-card sell-plan" data-tone={PLAN_TONES[plan.id] ?? "moss"}>
                  <h3>{t(`upgrade.plans.${plan.id}.name`)}</h3>
                  <p className="sell-plan-price">
                    {t(Number(plan.monthly_price) ? "upgrade.price.freeForNow" : "upgrade.price.free")}
                  </p>
                  <ul>
                    <li>{t("upgrade.features.listings", { count: plan.max_post_count })}</li>
                    <li>{t("upgrade.features.photos", { count: plan.max_images_per_post })}</li>
                    {/* A feature the plan lacks gets a dash, not the tick the included ones have. */}
                    {auctionsOn && <li className={plan.can_start_auction ? undefined : "is-missing"}>{t(plan.can_start_auction ? "upgrade.features.auctions" : "upgrade.features.noAuctions")}</li>}
                  </ul>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="sell-section" aria-labelledby="sell-steps">
        <div className="sell-inner">
          <h2 id="sell-steps">{t("sellOnReptilian.stepsHeading")}</h2>
          <ol className="sell-steps">
            {STEPS.map((key) => <li key={key}>{t(`sellOnReptilian.steps.${key}`)}</li>)}
          </ol>
          <Link to={signedIn ? applyLink : "/signin?mode=register&next=/sell"} className="sell-primary">
            {t(signedIn ? "sellOnReptilian.apply" : "sellOnReptilian.register")}
          </Link>
        </div>
      </section>

      <section className="sell-section" aria-labelledby="sell-faq">
        <div className="sell-inner">
          <h2 id="sell-faq">{t("sellOnReptilian.faqHeading")}</h2>
          <div className="sell-faq">
            {FAQ.map((key) => (
              <details key={key}>
                <summary>{t(`sellOnReptilian.faq.${key}.question`)}</summary>
                <p>{t(`sellOnReptilian.faq.${key}.answer`)}</p>
              </details>
            ))}
          </div>
          <p className="sell-questions">
            <Trans
              i18nKey="sellOnReptilian.questions"
              values={{ email: SUPPORT_EMAIL }}
              components={{ email: <a href={`mailto:${SUPPORT_EMAIL}`} /> }}
            />
          </p>
        </div>
      </section>
    </div>
  );
}
