# Reptilian

Reptilian is a reptile marketplace app with a React + Vite frontend and a Django REST API backend.

## Project overview

This project is organized into two main app areas:

- **Frontend** — React UI for browsing listings, posting animals/equipment, and managing seller
  accounts. See [Frontend/README.md](Frontend/README.md).
- **Backend** — Django + DRF API for authentication, listings, filtering, and seller logic. See
  [backend/README.md](backend/README.md).

## Tech stack

- Frontend: React 19, Vite, Tailwind CSS, i18next
- Backend: Django 5, Django REST Framework
- Database: SQLite for local development
- Auth: token-based authentication via Django REST Framework's authtoken
- CORS: enabled for local frontend development ports

## Repository structure

```text
reptile_website/
├── .github/
│   ├── AGENTS.md               # guide for AI coding agents (source of truth)
│   └── copilot-instructions.md # Copilot summary, points to AGENTS.md
├── AGENTS.md / CLAUDE.md       # pointers to .github/AGENTS.md for agents that look at the root
├── backend/
│   ├── account/            # auth + seller profile
│   ├── post/                # listings, species, image/post limits
│   ├── backend/              # project settings, urls
│   ├── manage.py
│   ├── requirements.txt
│   ├── db.sqlite3            # local dev database
│   └── README.md
├── Frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   ├── vite.config.js
│   ├── index.html
│   └── README.md
├── docs/
│   ├── README.md               # index of docs and what each one is for
│   ├── API_ENDPOINTS.md         # current API contract (source of truth)
│   ├── DEV_TROUBLESHOOTING.md   # seeding data, db reset, curl examples
│   └── SYSTEM_DESIGN.md         # original architecture vision doc
├── start-dev.sh
├── stop-dev.sh
└── README.md
```

## Local setup

### Start and stop both services

From the project root:

```bash
./start-dev.sh
./stop-dev.sh
```

This runs the backend at `http://127.0.0.1:8000` and the frontend at `http://127.0.0.1:5173`. Runtime
logs are written under `.dev/logs/`.

### Frontend only

```bash
cd Frontend
npm install
npm run dev
```

Runs at `http://localhost:5173`. Details in [Frontend/README.md](Frontend/README.md).

### Backend only

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # sets DJANGO_DEBUG=1; without it Django refuses to start with no secret key
python3 manage.py migrate
python3 manage.py runserver
```

Runs at `http://127.0.0.1:8000/`. Details in [backend/README.md](backend/README.md).

## API overview

Full request/response examples live in [docs/API_ENDPOINTS.md](docs/API_ENDPOINTS.md).

Conventions every endpoint follows:

- Everything lives under `/api/v1/`. URL segments are plural, kebab-case nouns (`/live-animals/`,
  `/saved-searches/`); JSON fields and query parameters are `snake_case`.
- Errors are `{"detail": "message"}` for the request as a whole (always one string) and/or
  `{"field": ["message", …]}` for particular fields. Messages follow `Accept-Language`.
- Lists are paginated: `{count, next, previous, results}` (`?page=N`).
- The person selling appears as a nested `seller` object (`id`, `username`, `display_name`,
  `is_commercial`, `verified_seller`, `seller_rating`, `total_reviews`) on listings and auctions, never
  with contact details.

### Authentication (`/api/v1/auth/`, JWT)

- `POST /register/`, `POST /login/` (username or email; returns `access` + `refresh`), `POST /google/` (Google's ID token; same answer), `POST /line/` (LINE Login's `code`, `redirect_uri` and `nonce`; signs in, signs up, or links LINE to the signed-in account), `POST /refresh/` (returns a new pair), `POST /logout/`, `GET /me/`
- `POST /verify-email/`, `POST /verify-email/resend/`, `POST /password-reset/`, `POST /password-reset/confirm/`: the one-time links emailed after sign-up and for a forgotten password
- `POST /password-change/` (auth required): `current_password` and `password`; signs other devices out and returns a new pair

### Account (`/api/v1/account/`)

- `GET`/`PATCH /profile/` (auth required) — includes current post/image usage and remaining quota.
  Writable: `username`, `email`, `first_name`, `last_name` (`display_name` is derived from them), `bio`,
  and the contact fields shared with the other side of a deal: `phone_number`, `line_id`,
  `contact_email`, `instagram`, `facebook`. Plan, limits, rating and verification fields are read-only.
- `GET /plans/` — public plan comparison
- `POST /phone/send-code/` (`phone_number`, a Taiwan mobile) and `POST /phone/verify/` (`code`): verify a
  phone by text message (needed to bid in direct auctions). One account per verified number; changing
  `phone_number` on the profile clears `phone_verified`. `line_chat_enabled` (needs a `line_id`) adds the
  "Message seller on LINE" button to the account's listings.

### Posts (`/api/v1/posts/`)

- `GET`/`POST /live-animals/`, `GET`/`PATCH`/`DELETE /live-animals/<id>/`
- `GET`/`POST /equipment/`, `GET`/`PATCH`/`DELETE /equipment/<id>/` — equipment has a `category`
  (`enclosure`, `heating`, `lighting`, `climate`, `substrateDecor`, `transport`, `other`) and a
  `condition` (0–2); the list filters by both, plus price, location, shipping and posting date
- `?ordering=recommended` (newest first, nudged up for complete listings and well-reviewed sellers),
  `-created_at,-id`, `price,-id` or `-price,-id` on either list; `GET /<id>/similar/` — up to 6
  published listings like this one (same species or equipment type), public
- `?species_name=A,B` matches any of several species (or their aliases); `GET /species/` — each with
  its `aliases` and `listing_count`. A live-animal listing takes `species` (an id) or
  `requested_species` (a typed name): a name that isn't a species or alias is held for staff review,
  and the listing stays unpublished (`species_review`) until staff map or add the species

#### Creating and editing a listing

`POST` creates and `PATCH` edits (only the owner), both with a JSON body using these fields; the frontend
builds it in `buildListingPayload` (`Frontend/src/api/listingsApi.js`):

| Fields | Listing type | Notes |
| --- | --- | --- |
| `title`, `description`, `price`, `location`, `shipping_methods` | both | `location` is a city code (`TPE`, …); `shipping_methods` from `localPickup`, `shipping` |
| `species` or `requested_species`, `sex`, `genetics`, `life_stage`, `age_years`, `weight_grams`, `size_cm`, `diets` | live animals | `sex` is `1.0`, `0.1` or `unsexed`; `genetics` is genes joined with `/` (read back as `genes`) |
| `category`, `condition` | equipment | see above |
| `status` | both | `available`, `reserved`, `sold`; sent on its own by My listings |

The response is the listing as its owner sees it. `id`, `seller`, `species_name`, `species_review`,
`genes`, `is_hidden`, `is_favorite`, `posted_days`, `created_at`, `updated_at`, `image`, `gallery` and
`thumbnail` are read-only. `contact_info` is a legacy field that clients leave out: buyers and sellers exchange the
details on their accounts (see Privacy in `.github/AGENTS.md`). Photos are set afterwards with
`POST /<id>/photos/` (multipart): `photos` (the new files) and `order`, a JSON list of the final photos,
cover first, where each entry is a current photo URL to keep or `new:<n>` for the n-th upload. Photos
left out are deleted. That endpoint enforces the plan's photo limit and 5 MB per file, and stores a
card-sized WebP copy of the cover as `thumbnail` (empty for photos not uploaded here).

`description` is optional. A new listing that repeats one of the seller's unsold ones (same title, species
or category, and price) or reuses one of their photos is refused with `duplicate_of` in the error
(`[{id, category, title}]`); send `confirm_not_duplicate: true` (on the listing or the photos upload) to
post it anyway.

`POST /<id>/line-chat/` (signed-in, email-verified buyers; rate limited) returns `{line_url}` when the
seller has turned on LINE messages; the LINE ID is never in listing JSON. `/s/posts/<id>` and
`/s/equipment/<id>` (outside `/api/`) are share pages with link-preview tags that send people on to the
listing.

Lists of listings (the list itself, `mine/`, `favorites/`, `<id>/similar/`) feed the cards, so their
items leave out `description`, `guide_notes` and `gallery`; `GET /<id>/` has every field.

### Sellers (`/api/v1/sellers/`)

- `GET /<id>/` — public profile (no contact details); `GET`/`POST`/`DELETE /<id>/reviews/`

### Feature switches (`/api/v1/features/`)

- `GET /` — public: which switchable parts of the site are on, e.g. `{"auctions": false}`. Staff flip
  them under Feature switches in the admin, or with `manage.py feature auctions on|off`.

### Auctions (`/api/v1/auctions/`)

Auctions can be switched off (they start off). While off, starting auctions, deposits, bids, buy now
and the seller bond are refused with a 400/403; auctions and orders already under way still finish.

- `GET /`, `GET /<id>/` — public; each auction includes a `listing` summary (title, cover photo,
  species, genes) for cards, and the anti-sniping rule (`extend_window_minutes`, `extend_by_minutes`):
  a bid near the end extends `ends_at`
- `POST /` — paid commercial accounts only. New auctions are `payment_mode: "direct"` (no deposit, no
  buy-now, no fee; the winner pays the seller) unless `AUCTION_DEPOSITS_REQUIRED` is on, which brings
  back `"platform"` auctions (deposits, all money through us)
- `GET /bidding-status/` (auth required): what the user still needs to bid in a direct auction (LINE
  linked, verified phone), their strikes and their new-bidder limits
- `POST /<id>/deposit/`, `GET`/`POST /<id>/bids/`, `POST /<id>/cancel/`, `POST /<id>/buy-now/`,
  `GET`/`POST /seller-bond/` (auth required)
- `/orders/`: after a sale, the buyer's and seller's view of it (pay, hand over, confirm, report a
  problem, runner-up offers). Direct auctions instead have `POST /orders/<id>/payment-received/` and,
  after the payment deadline, `POST /orders/<id>/report-non-payment/` (seller; gives the buyer a strike,
  and `BIDDING_STRIKE_LIMIT` strikes stop them bidding), and `POST /orders/<id>/accept/` (a runner-up
  taking the seller's offer)

### Wanted ads (`/api/v1/wanted/`)

- `GET /`, `GET /<id>/` — public open ads (`?species=`, `?location=`); `POST /` — a verified buyer
- `GET /mine/`; `GET`/`POST /<id>/replies/` — sellers answer, only the buyer reads the answers
- `POST /<id>/report/` — same reasons as a listing report; enough reporters hide the ad until staff review it

### Offers, deals and questions (`/api/v1/offers/`, `/api/v1/deals/`, `/api/v1/questions/`)

- Offers (a price or a swap) go back and forth until the seller accepts, which opens a deal: a
  reservation, a meet-up, a two-sided handover checklist and messages after handover. Each side sees the
  other's contact details only on the deal page once the seller accepts.
- Questions on a listing become public once the seller answers; contact details are refused.

### Staff (`/api/v1/staff/`)

Staff accounts only, after confirming an authenticator code (`2fa/`). Every change is written to the
audit log. Queues: `reports/` (listings, accounts and wanted ads), `species-requests/`, `permits/`,
`applications/`, `money/`, `shill-flags/`; plus `listings/`, `accounts/`, `banner/`, `switches/`, `audit/`.

### More

- `/api/v1/seller-tools/` (saved replies, away mode, sales and CSV), `/api/v1/passports/` (animal
  passports), `/api/v1/hatch-plans/` and `/api/v1/waitlist-spots/` (hatch waitlists),
  `/api/v1/genetics/` (genes, pairing calculator), `/api/v1/account/shop/` (shop page),
  `/api/v1/vet-clinics/`, `/api/v1/site/banner/` and `/api/v1/site/expos/` (public).

### Alerts (`/api/v1/alerts/`, auth required)

- `GET /` — the user's alerts, newest first (`title`, `body` in the request's language, `link`, `is_read`)
- `GET /unread-count/`, `POST /read-all/`, `POST /<id>/read/`
- Price drops, saved-search matches and species reviews are only alerts; an account whose unread
  alerts reach `ALERT_DIGEST_MIN_UNREAD` and have waited `ALERT_DIGEST_MIN_DAYS` gets one summary email
  (`manage.py send_alert_digests`). Auction and order messages are alerts and are also emailed at once.

Notes:

- Anyone may read published listings; only the listing's owning account may update or delete it.
- JWT auth (`Authorization: Bearer <access>`) is required for authenticated requests; CORS allows local frontend ports (`5173`, `3000`).
- The backend models and serializers are the source of truth for field names and validation rules.

## Account model rules

The project supports a distinction between hobbyist and commercial users:

- Hobbyist accounts: no rating requirement, lower post/image limits
- Commercial accounts: rating is relevant, higher limits (higher still when paid)

This split is enforced on the `Account` model (see [backend/README.md](backend/README.md#domain-model))
and must stay consistent between model, serializer, and frontend copy.

## Post and image limit guidance

Post and image constraints are enforced in backend serializer logic (`PostLimitSerializerMixin`), not
only on the frontend, so the rules remain consistent across all clients. The frontend mirrors these
limits for immediate user feedback but is never the enforcement authority. The numbers per plan are
settings (`PLAN_*_MAX_LISTINGS`, `PLAN_*_MAX_PHOTOS`; see `backend/.env.example`). Until plans can be
paid for online, staff switch a seller to Commercial (or Pro, with "paid account") in the admin.

## Deployment

Production runs the frontend on Vercel (`reptilian.app`), the API on Heroku with Postgres
(`api.reptilian.app`) and uploaded photos on S3. [DEPLOYMENT.md](DEPLOYMENT.md) lists the one-time
setup and every environment variable.

## Contributor notes

- Keep frontend and backend responsibilities separated; treat the backend as the source of truth for
  API contracts.
- Update [docs/API_ENDPOINTS.md](docs/API_ENDPOINTS.md) when adding new fields, routes, permissions, or
  account rules.
- Open work and planned features are [GitHub Issues](https://github.com/Antonio-1110/Reptile_Website/issues); a PR that finishes one says
  "Closes #n" in its description.
