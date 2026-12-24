# Guide for AI Coding Agents

This is the single source of truth for any AI coding agent working in this repository (Claude Code,
Codex, Copilot, Cursor, Gemini, Aider, …). Tool-specific files (`/AGENTS.md`, `/CLAUDE.md`,
`.github/copilot-instructions.md`) only point here — edit this file, not them.

Humans are welcome too; it doubles as a fast onboarding page.

---

## 1. What this project is

A bilingual (English / Traditional Chinese) marketplace for reptile keepers in Taiwan: sellers list live
animals and equipment, buyers browse with rich filters, request a seller's contact details, report
listings, and bid in auctions.

| Part | Stack | Location |
| --- | --- | --- |
| Frontend | React 19, Vite 7, Tailwind CSS 4, i18next | `Frontend/` |
| Backend | Django 5.2, Django REST Framework 3.14, SimpleJWT, django-filter | `backend/` |
| Database | SQLite (local dev) | `backend/db.sqlite3` (not committed) |
| Reference docs | API contract, troubleshooting, vision doc | `docs/` (**git-ignored, local only**) |

Django apps in `backend/`:

- `account/` — `Account` user model (hobbyist vs commercial, paid tier, limits), profile and plans views
- `authentication/` — JWT auth at `/api/v1/auth/` (the only auth); `account/` serves `/api/v1/account/profile/` and `plans/`
- `post/` — listings (`LiveAnimalPost`, `EquipmentPost` on an abstract `BasePost`), `Species`, contact requests, reports, photo uploads
- `auction/` — auctions, bids, deposits; business rules live in `auction/services.py`
- `alerts/` — site alerts (`/api/v1/alerts/`); `alerts.services.notify()` is how the backend tells a user something, emailing only urgent ones right away
- `common/` — dev-only auth bypass middleware
- `features/` — feature switches staff flip in the admin (`/api/v1/features/`); `auctions` starts off
- `market/` — market statistics (listing events, daily view counts, search demand per distinct searcher); recorded by signals and best effort, staff-only, totals only
- `applications/` — in-site applications for a Commercial account, approved by staff
- `deals/` — offers (price or swap), reservations, meet-ups, the two-sided handover checklist, public listing questions, buyer reviews (`/api/v1/offers/`, `deals/`, `questions/`, `buyers/<id>/reviews/`)
- `genetics/` — gene catalog and pairing calculator (`/api/v1/genetics/`)
- `hatches/` — hatch waitlists: planned pairings buyers queue for, no deposit (`/api/v1/hatch-plans/`, `waitlist-spots/`)
- `passports/` — one page per animal with a feeding/shed/weight log, handed to the buyer (`/api/v1/passports/`)
- `sellertools/` — saved replies, away mode, sales record and CSV (`/api/v1/seller-tools/`)
- `shop/` — breeder shop pages (banner, story, breeding animals; `reptilian.app/@name`)
- `staff/` — the in-site staff page (`/api/v1/staff/`, staff with a confirmed sign-in code only), its audit log, site banner and expo calendar
- `vets/` — the reptile vet list (`/api/v1/vet-clinics/`)
- `wanted/` — wanted ads, sellers' replies to them, and reports (`/api/v1/wanted/`)
- `backend/` — settings and root URLs

Per-app detail: [README.md](../README.md), [backend/README.md](../backend/README.md),
[Frontend/README.md](../Frontend/README.md).

---

## 2. Commands

Run from the repo root unless stated. The Python virtualenv is **`.venv/` at the repo root**.

```bash
# One-time setup
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt
cp backend/.env.example backend/.env            # sets DJANGO_DEBUG=1 for local dev
(cd backend && ../.venv/bin/python manage.py migrate)
(cd Frontend && npm install)

# Run both servers (backend :8000, frontend :5173, logs in .dev/logs/)
./start-dev.sh
./stop-dev.sh

# Backend
cd backend
../.venv/bin/python manage.py test                     # full suite (~1 min)
../.venv/bin/python manage.py test post.tests.ListingPhotoUploadTests   # one class
../.venv/bin/python manage.py makemigrations <app> -n <descriptive_name>
../.venv/bin/python manage.py migrate
../.venv/bin/python manage.py seed_demo --reset        # demo accounts + ~70 listings
../.venv/bin/python manage.py close_auctions           # settle auctions past their end time
../.venv/bin/python manage.py feature auctions on       # feature switches (auctions start off; see §8)
../.venv/bin/python manage.py process_orders           # apply order deadlines (payment, handover, confirm)
../.venv/bin/python manage.py send_search_alerts       # alert users to new listings matching their saved searches
../.venv/bin/python manage.py send_alert_digests       # email a summary of unread alerts that have piled up
../.venv/bin/python manage.py make_thumbnails          # card-sized copies of cover photos uploaded before they existed
../.venv/bin/python manage.py backfill_market_events  # once: market history for listings from before recording began
../.venv/bin/python manage.py expire_listings         # daily: ask sellers to renew stale listings, expire unrenewed ones
../.venv/bin/python manage.py send_weekly_digest      # daily: the opt-in "new this week" email (at most one a week each)
../.venv/bin/python manage.py find_contact_details    # list old public text that still holds contact details
../.venv/bin/python manage.py makemessages -l zh_Hant  # after adding translatable strings
../.venv/bin/python manage.py compilemessages         # .mo isn't committed; start-dev.sh and tests run this
../.venv/bin/python manage.py check --deploy           # production settings audit

# Frontend
cd Frontend
npm run lint
npm test               # Vitest + React Testing Library (src/**/*.test.js[x])
npm run e2e            # Playwright: starts its own backend (:8001, throwaway DB) + Vite (:5174)
npm run build          # also catches import/JSX errors lint misses
npm run dev
```

Demo accounts (after `seed_demo`) all use password `DemoPass123!` — see the table in
[backend/README.md](../backend/README.md#demo-data) for which account exercises which scenario
(e.g. `mei_lin` is a hobbyist at the post cap, `apex_exotics` is a paid commercial seller).

---

## 3. Rules that must not be broken

These are invariants. If a task seems to require breaking one, stop and ask the user.

**Backend is the authority.**
- Validation, limits, ownership and permissions are enforced server-side. Frontend checks are only for
  fast feedback and must mirror (never replace) the backend.
- Account limits live on the `Account` model (`max_post_count`, `max_images_per_post`,
  `can_start_auction`, …), which reads the numbers from the `PLAN_*_MAX_LISTINGS` / `PLAN_*_MAX_PHOTOS`
  settings. Read them from the model; never hard-code them elsewhere.
- Post and image limits are enforced by `PostLimitSerializerMixin` (`post/serializer.py`) and the
  `photos` action (`ListingPhotoUploadSerializer`).
- Auction rules belong in `auction/services.py`, and post-sale order rules in `auction/orders.py`, not in
  views or serializers. Marketplace policy numbers (deadlines, fee, seller bond, review threshold, rate
  limits) are settings read from environment variables; never hard-code them.
- Users can never grant themselves a plan or reputation. `account_type`, `is_paid_account`,
  `verified_seller`, `seller_rating` and `total_reviews` are read-only on the profile and registration
  endpoints. Commercial (and Pro) is set only by staff in the admin, granted on request by email until
  plans can be paid for online, or later by a payment-confirmed upgrade flow; the rating and review count are only ever recomputed from `Review` rows (`account/reviews.py`).

**Privacy.**
- Public listing responses must not contain `contact_info`, the seller's `email`, `phone_number`,
  `personal_id`, `line_id`, `contact_email`, `instagram` or `facebook`. Account contact fields are only
  on `ProfileAccountSerializer` (the user's own profile). `OwnerOnlyContactInfoMixin` and
  `PublicSellerSerializer` implement this — reuse them for any new listing-like serializer.
- A seller's contact details are never handed to someone just for asking: that's how scrapers harvest
  them. `POST …/<id>/contact/` sends the *buyer's* details to the seller (the seller then reaches out).
  The two sides of a sale see each other's details only through their order
  (`OrderSerializer.counterpart`, gated by `orders.CONTACT_STATUSES`). `Account.contact_details()` is
  the one source for what gets shared.
- The one exception is "Message seller on LINE", and only for sellers who opt in (`line_chat_enabled`):
  `POST …/<id>/line-chat/` returns the seller's LINE link to a signed-in, email-verified buyer, rate
  limited per hour and per day (`LINE_CHAT_DAILY_SELLER_LIMIT`). The LINE ID itself never appears in
  listing JSON; `PublicSellerSerializer` only says whether the button applies (`line_chat`).
- Money the platform takes (deposits, buy-now payments, seller bonds) goes through the gateway in
  `auction/payments.py`. The only flow where a buyer pays a seller directly is a *direct* auction
  (`Auction.PaymentMode.DIRECT`, what new auctions get while `AUCTION_DEPOSITS_REQUIRED` is off): no
  deposit, no buy-now, no fee, and sellers are protected by the bidding rules in
  `auction/services.bidding_status` (LINE linked, verified phone, strikes, new-bidder limits). Don't add
  other direct-payment flows.
- Only a listing's owner may modify it (`IsPostOwnerOrReadOnly`). New write actions must keep that.

**Secrets and local data never enter git.**
- `backend/.env`, `backend/db.sqlite3`, `backend/media/`, `superuser.txt`, `.venv/` are ignored.
  Don't add them, don't paste their contents into code, docs, commits or PR descriptions.
- Configuration comes from environment variables (`DJANGO_*`, see `backend/.env.example`). Never
  hard-code a secret key, host name or credential in `settings.py`.
- `DEBUG` defaults to off. Don't flip the default.

**Both languages, always.**
- Every user-facing frontend string goes through `t("…")` with the key added to **both**
  `Frontend/src/i18n/locales/en/<section>.js` and `zh/<section>.js` (Traditional Chinese, Taiwan
  usage). `npm test` fails if a key is missing from either language.
- Terminology: a listing is **刊登** (never 商品; count it with 則), the marketplace is **市集**, and
  English calls it a "listing" (not a "post"). English headings and buttons use sentence case.
- Every user-facing backend message (validation errors, API `detail` strings, emails) is wrapped in
  `gettext` (`_()`), using `%(name)s` placeholders, then added to
  `backend/locale/zh_Hant/LC_MESSAGES/django.po`. Commit only the `.po`: the compiled `django.mo` is
  git-ignored and built by `compilemessages` (which `start-dev.sh`, `manage.py test` and CI run).

---

## 4. How the pieces fit

### API map

| Base path | What | Auth |
| --- | --- | --- |
| `/api/v1/auth/` | `register/`, `login/` (JWT pair; username or email), `google/`, `refresh/`, `logout/`, `me/`, `verify-email/`, `password-reset/`, `password-change/` | JWT |
| `/api/v1/account/` | `profile/` (quota info used by the listing editor), `plans/`, `phone/send-code/`, `phone/verify/` | profile, phone: JWT; plans: public |
| `/api/v1/posts/live-animals/`, `/api/v1/posts/equipment/` | CRUD, `mine/`, `<id>/contact/`, `<id>/report/`, `<id>/photos/`, `<id>/similar/` | read: public; write: owner |
| `/api/v1/posts/species/` | species lookup | public |
| `/api/v1/sellers/<id>/` | seller's public profile (no contact details) | public |
| `/api/v1/auctions/` | auctions, deposits, bids, `bidding-status/`, `orders/` (direct auctions add `accept/`, `payment-received/`, `report-non-payment/`) | read: public; write: authenticated |
| `/api/v1/alerts/` | the user's site alerts, `unread-count/`, `read-all/`, `<id>/read/` | JWT (own alerts only) |
| `/api/v1/wanted/` | wanted ads, `mine/`, `<id>/replies/`, `<id>/report/` | read: public; write: owner; replies/report: signed in |
| `/api/v1/offers/`, `/api/v1/deals/`, `/api/v1/questions/` | offers, reservations and handovers between one buyer and one seller; public Q&A on a listing | the two sides (questions: public once answered) |
| `/api/v1/staff/` | the staff page: dashboard, reports, listings, accounts, species, permits, applications, money, banner, switches, audit | staff with a confirmed sign-in code |
| `/api/v1/seller-tools/`, `/api/v1/passports/`, `/api/v1/hatch-plans/` | seller tools, animal passports, hatch waitlists | JWT (own data); passports and hatch plans have public pages |

API conventions (keep new endpoints to them): everything under `/api/v1/`, plural kebab-case URL
segments, `snake_case` fields; errors are `{"detail": "one string"}` and/or `{"field": ["…"]}`
(`common/exceptions.py`; raise `ValidationError`/`AuctionError` rather than building error responses);
the seller is a nested `seller` object (`PublicSellerSerializer`), not flat `seller_*` fields.
| `/media/…` | uploaded listing photos (served by Django only when `DEBUG`) | public |

Full request/response examples: `docs/API_ENDPOINTS.md` (local only). When you change the contract,
update that file **and** the API overview in the root README.

### Frontend data flow

- Routing uses React Router (`react-router`, declarative `<Routes>` in `App.jsx`); add routes there.
  Internal links are `<Link to>` and code navigates with `useNavigate()`, not `window.location`
  (sign-in and sign-out are the exceptions: they reload so nothing from the old session lingers).
- **All network calls go through `src/api/`.** `http.js` → `apiFetch` (adds `Accept-Language`,
  translates network errors); `authApi.js` → `authFetch` (adds JWT, refreshes once on 401, sets JSON
  `Content-Type` unless the body is `FormData`); `listingsApi.js` → listing calls and the mapping
  between UI names and API names (`lifeStage` ↔ `life_stage`, `weight` ↔ `weight_grams`, …).
- Marketplace filtering, search and pagination happen on the server (`post/filters.py`);
  the client requests one page at a time. Don't reintroduce "download everything and filter".
- Async error state uses `utils/errorState.js` (`toErrorState` / `errorText`) so messages follow a
  language switch.
- Photos: the editor saves the listing first, then `saveListingPhotos()` posts multipart to
  `<id>/photos/` with the final `order` (kept photo URLs and `new:<n>` for uploads, cover first), so
  sellers can reorder or remove photos without re-uploading; `image` is the cover and `gallery` lists
  every photo, cover first. Cards show `thumbnail` (a small copy of the cover) when there is one;
  the listing page shows the originals. List responses leave out `description`, `guide_notes` and
  `gallery` (`CompactListMixin`), so pages that need them load the listing itself.

### Local dev auth bypass

With `DJANGO_DEBUG=1`, any request **without** credentials is treated as the superuser `dev-user`
(`common/middleware.py`). Consequences for agents:
- `curl` writes succeed without a token locally — that does **not** mean the endpoint is protected
  correctly. Verify permissions with the test suite (tests run with `DEBUG=False`) or with a real
  token for a non-owner account.
- To see the truly anonymous view, test in the suite or run with `DJANGO_DEBUG=0 DJANGO_SECRET_KEY=x`.

---

## 5. Code conventions

Match the surrounding code; when in doubt, copy the nearest similar thing.

**Backend**
- Shared behaviour across the two listing types is written once as a mixin (`ContactSellerMixin`,
  `ReportListingMixin`, `OwnListingsMixin`, `ListingPhotosMixin`) and added to both viewsets.
- Listing-type-specific relations use a pair of nullable FKs (`live_animal_post` / `equipment_post`)
  plus a `post` property — follow this pattern rather than introducing generic relations.
- `post/serializer.py` is singular; other apps use `serializers.py`.
- Use `select_related` / `prefetch_related` on list querysets; check for N+1 queries when adding
  nested serializer fields.
- SQLite can't do JSONField `contains`; see `json_list_has_any` in `post/filters.py`.
- Every model change ships with a named migration in the same change. Never edit an applied migration.
- Tests: `APITestCase`, one class per feature, descriptive `test_…` names that read as behaviour.
  `post/tests.py` is indented with **tabs** — keep each file's existing indentation. Use
  `override_settings(MEDIA_ROOT=tempdir)` for anything that writes files.

**Frontend**
- Plain JavaScript + JSX (no TypeScript). Function components and hooks only.
- One `.css` file per component, imported by that component; global tokens live in `src/index.css`.
- Shared UI goes in `components/`; components used by a single page live next to that page
  (see `pages/ListingEditor/components/`).
- Revoke `URL.createObjectURL` previews when they're replaced or unmounted (see `MediaUploader`).
- Lookup tables (locations, species, limits) belong in `src/constants/` — one source of truth each.

**Comments** explain *why* (a constraint, a trade-off, a non-obvious consequence), not *what*.

---

## 6. Working effectively as an agent

### Before you change anything
1. Read the files you'll touch **in full**, plus one example of the pattern you're extending
   (e.g. an existing mixin before adding a new one).
2. Run the relevant tests first to get a baseline, so you can tell your failures from pre-existing ones.
3. Check `git status`. Other agents or the user may be editing in parallel — the working tree can change
   under you. Prefer small exact-match edits over rewriting whole files, and re-read a file if it
   changed since you last looked.

### While changing
- Keep diffs focused on the task. Note unrelated problems in your summary (or as a GitHub issue) instead
  of fixing them in passing.
- Changing an API field? Update, in the same change: serializer → tests → `src/api/*` mapping →
  components → docs.
- Adding a user-facing string? Add both translations (§3).
- Prefer existing dependencies. If a new one is warranted, add it to `backend/requirements.txt`
  (pinned) or `Frontend/package.json` and say why.

### Verify before declaring done
CI (`.github/workflows/ci.yml`) runs on every PR: backend `check`, `makemigrations --check`, the test
suite (with `DEBUG` off), frontend `lint`, `test` + `build`, and the Playwright end-to-end flows. Run the same locally before pushing; CI green
is the floor, not the bar.

Tests passing is necessary, not sufficient, for web work. Pick what fits the change:

| Change | Minimum verification |
| --- | --- |
| Backend logic / permissions | `manage.py test`, including a new test for the new behaviour and its failure case |
| API contract | tests + `curl` the real endpoint and inspect the JSON shape |
| Frontend code | `npm run lint`, `npm test` and `npm run build` (add a `*.test.js[x]` next to logic you change) |
| UI / user flow | run both servers and exercise the flow in a browser (or with a browser-automation tool): happy path, an error path, both languages, and a narrow (~375 px) viewport |
| Settings / deploy | `manage.py check --deploy` with production-like env vars |

Useful tricks:
- The DRF browsable API (`http://127.0.0.1:8000/api/v1/posts/live-animals/`) is the quickest way to see
  real responses and try filters.
- Start a throwaway backend on another port (`runserver 127.0.0.1:8010`) for end-to-end checks
  without disturbing the user's running server; clean up any records you create.
- In the browser, the Network tab (or your automation tool's request log) is the truth about what
  the frontend actually sent — check it before blaming the backend.
- The user's shell is zsh: quote globs in commands (`grep --include='*.jsx'`), or zsh will error with
  "no matches found".

### Report honestly
Pull requests follow `.github/pull_request_template.md`.
Say what you verified and how, what you didn't verify, and anything left for the user (migrations to
run, env vars to set, servers to restart). Never commit or push unless asked (being asked to work on
issues counts; see "Working through the issue backlog").

### Working in parallel with other agents
Several agents often work on separate branches at once. Almost every conflict so far has been in the
same few shared files: the locale files, `django.po`, the old `TODO.md` (now GitHub Issues), the
READMEs, `App.jsx` routes and `post/migrations/`. To keep merges cheap:
- Branch from the **latest `master`** and keep the PR to one feature (or one batch of related issues,
  below). Merge `master` into your branch
  (don't rebase a pushed branch) right before asking for review.
- Put a new feature's strings in **its own section file** (`i18n/locales/en/<section>.js` plus the
  `zh/` twin; it's loaded automatically) rather than adding to a shared one, and don't reorder or
  reformat existing keys. Add new routes in `App.jsx` next to, not in the middle of, others.
- Leave the READMEs and `AGENTS.md` alone unless the change needs them; note doc
  updates in the PR description, and they can be batched into a docs PR.
- Resolving a conflict in a translation file means **keeping both sides' keys** (per key or msgid),
  then running `makemessages` and `npm test` (which checks both languages match). Never resolve
  these with a whole-file "accept incoming/current".
- Two branches that both add a migration to the same app need a merge migration
  (`makemigrations --merge`, renamed descriptively) once the second one reaches `master`.

### Working through the issue backlog
[GitHub Issues](https://github.com/Antonio-1110/Reptile_Website/issues) are the backlog. When the user
asks you to "work on issues", "pick something from the backlog" or similar, find the work yourself;
don't ask them to paste issue text. That request is also permission to branch, commit, push and open a
draft PR for the batch. It is **not** permission to merge: merging stays with the user.

Use `gh` (`gh issue list`, `gh issue view <n> --comments`) if it is installed and authenticated,
otherwise the GitHub tools your environment provides (cloud sessions usually have no `gh`). Read each
candidate issue's full body **and comments**; decisions and changed requirements often live there.

**Choosing issues**
- Prefer `high priority`, then `feature` and `tech debt`; `nice to have` only when asked or nothing else
  is actionable. Prefer an `agent-ready` label if one ever exists.
- Skip `needs decision` issues unless the user (in this conversation or in an issue comment) has made
  the decision. You may list the open question for them instead.
- `deployment` issues usually depend on a hosting choice (#42) or production access; do only the
  in-repo part (settings from env vars, docs, commands) and say what's left for the user.
- Skip an issue that already has an open PR or an assignee other than you.

**Batching:** don't open one PR per issue. Read the code the candidates touch, then group 2–5 issues
that share a subsystem or implementation work, enable one another, or are easiest to test and review
together (PR #69 closed #66–#68 this way). Keep an issue on its own when it is unrelated, needs its own
architectural change, is risky, or would make the combined PR hard to follow. If the user hasn't
approved a batch, pick the most useful one, say which issues and why, and start.

**Implementing:** one branch per batch, from freshly pulled `master` (`git fetch origin master`).
Everything else in this guide still applies: the §3 invariants, both languages with new strings in
their own section file, only the `.po` committed (never `django.mo`), named migrations, and the §6
verification table. Prefer one commit per issue where practical, with the issue number in the message
(`feat: species care sheet page (#51)`). Stay inside the issues' scope; file new issues for what you
notice on the way.

**Self-review before the PR:** read the whole diff against every issue in the batch and check each
requirement is actually met; run the checks CI runs (§6) and fix what fails. Don't add unrelated
improvements at this stage.

**The PR:** one draft PR for the batch, using `.github/pull_request_template.md`. Under "What and why"
put a `Closes #n` line for each issue it fully finishes (use "Part of #n" for partial work). Put
anything needing human judgement under "Follow-ups / needs a decision": design trade-offs, ambiguous
requirements you resolved, behaviour you couldn't test, risky changes, policy numbers you assumed.
Then drive it until CI is green, and mark it ready for review. Don't merge it, and don't enable
auto-merge.

**Stop and ask** when requirements conflict, an architectural choice has significant trade-offs,
the change would be destructive (dropping data or columns, deleting records, rewriting history), it
would touch production or real money, or an issue is too ambiguous to implement safely. Otherwise
proceed without waiting.

---

## 7. Web development checklist

Apply these whenever you build or review a feature — they're the common gaps in this kind of app.

- **Security:** authorization checked on every write and on object-level reads of private data; no
  secrets or personal data in public responses, logs or URLs; validate uploads server-side (type via
  Pillow, size, count); never trust a client-supplied owner/account id — take it from `request.user`.
- **Data integrity:** enforce invariants with database constraints where possible (see the
  `CheckConstraint`/`UniqueConstraint`s in `auction/models.py`), and use `transaction.atomic` plus
  `select_for_update` for races such as concurrent bids.
- **Performance:** paginate lists; avoid N+1 queries; debounce search input; don't block rendering on
  non-critical requests; size images sensibly.
- **UX states:** every async view has loading, empty, error and success states; disable buttons while
  submitting; errors say what to do next.
- **Accessibility:** real `<button>`/`<label>` elements, `alt` text on images, `role="alert"` for
  errors, visible focus, keyboard-reachable dialogs (use `hooks/useDialogFocus`: focus in, Tab
  trapped, Escape closes, focus returns), inputs named even when they only show a placeholder, colour
  contrast in the tokens (light text goes on `--color-accent`/`--color-accent-strong`, never on
  `--color-accent-bright`).
- **i18n:** no string concatenation for sentences (use interpolation), dates and prices formatted
  per locale, layouts that tolerate longer or shorter translations.
- **Responsiveness:** check narrow phones and wide desktops; no horizontal scrolling.
- **Resilience:** handle 401 (token expired), 403, 404 and network failure explicitly in the UI.

---

## 8. Known gotchas

- If the site shows no listings, check the backend first: `curl http://127.0.0.1:8000/api/v1/posts/live-animals/`
  and `.dev/logs/backend.log`. A stale `.dev/pids` makes `start-dev.sh` refuse to start; run
  `./stop-dev.sh` first. `start-dev.sh` uses `.venv/` at the repo root (then `backend/.venv`, then the
  system `python3`, which usually lacks Django).
- Auth is JWT only (`/api/v1/auth/`, `authFetch` on the frontend). The old `/api/auth/` token endpoints
  were retired; a dev database may still have an unused `authtoken_token` table.
- Seeded listing photos are hot-linked Wikimedia URLs; uploaded ones are absolute URLs under
  `/media/`. Code that deletes photo files must only touch the latter (see
  `ListingPhotosMixin._delete_uploaded_photos`).
- `docs/` is git-ignored, so doc changes there don't show up in diffs or PRs.
- After pulling someone else's work, run `migrate` — unapplied migrations (e.g. `auction`) cause
  `no such table` errors in the shell and dev server.
- Auction payments (deposits, buy-now) are paid instantly when `DEBUG` is on (`InstantPaymentGateway`)
  and require staff confirmation in the admin otherwise.
- Buy-now emails are sent with `transaction.on_commit`; in tests wrap the request in
  `self.captureOnCommitCallbacks(execute=True)` or `mail.outbox` stays empty.
- `makemessages` / `compilemessages` need GNU gettext (`apt install gettext`, `brew install gettext`).
  Without it the dev server and tests still run, but Chinese API messages fall back to English (a
  warning says so) and the tests of Chinese responses fail.
  New msgids for an existing string come out `#, fuzzy` with the old translation pre-filled: translate
  them and drop the flag, or the new text silently falls back to English.
- A live-animal listing can have no `species`: a typed species that isn't in the list (or an alias)
  waits for staff review (`post/species.py`, admin: Species requests), and until then the listing is
  unpublished like a hidden one. Any new public queryset of live animals must filter by
  `LiveAnimalPost.PUBLISHED`, and code reading `post.species.name` must allow for `None`.
- Deleting a listing, an account or an auction is refused (`ProtectedError`, a 400 from the API) while
  an auction on it runs or still holds money (`cascade_unless_money_held` in `auction/models.py`).
  Code that deletes such data on purpose, like `seed_demo --reset`, removes the money records first.
- Auctions are behind a feature switch (`features/switches.py`) that starts **off**, so locally the
  auction pages and buttons are hidden until you run `manage.py feature auctions on` (or tick it in the
  admin). The backend checks it in `auction/orders.check_auctions_enabled`; auction tests turn it on in
  `setUp` (`set_enabled('auctions', True)`), and the frontend tests start with every switch on
  (`test/setup.js`, `setFeatures`).
- New auctions are *direct* (no deposit) unless `AUCTION_DEPOSITS_REQUIRED=1`; seeded demo auctions and
  ORM-created ones default to deposits (`payment_mode='platform'`). `auction/tests.py` forces deposits on;
  `auction/test_direct.py` covers direct mode. Bidding in one needs LINE linked and a verified phone:
  locally the SMS code is only printed to the backend log (`SMS_BACKEND` defaults to the console backend).
- Rate limits are off in tests (dummy cache; see `CACHES` in settings); `common/tests.py` shows how to
  test them. Locally, logging in more than 10 times a minute (e.g. a browser-automation script) gets
  `429` responses.

---

## 9. Keeping this file useful

Update this guide in the same change when you add an app, a command, an invariant, or discover a
gotcha that cost you time. Keep it scannable — link to READMEs for detail rather than duplicating
them. The project backlog is [GitHub Issues](https://github.com/Antonio-1110/Reptile_Website/issues) (labels: `high priority`, `needs decision`,
`feature`, `deployment`, `tech debt`, `nice to have`); reference one with "Closes #n" in the PR.
