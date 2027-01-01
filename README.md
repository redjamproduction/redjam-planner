# Rezia & Jamal · Couples Wedding Planner

A private planning app for couples who book REDJAM. Built from the "Client Wedding Planner"
Canva template (all 19 sections) and styled after reziaandjamal.com.

**Stack:** React + Vite, Firebase Authentication, Cloud Firestore, Firebase Hosting (all on the free
**Spark** plan), plus a small free **Cloudflare Worker** for payments (`payments/`), so Firebase never
needs the paid plan and the Gemini voice stays on Google's free tier.

## What couples get
- Sign in with email/password or Google; invite a partner with a code or link; live sync between both of them.
- 19 sections: About Us, Inspiration (mood boards, palette, saved links), Wedding Overview (72-item
  checklist, key dates, appointments, vows), Research (side-by-side vendor comparisons with Y/N
  matrices and questions to ask), Budget (categories, estimated/actual, deposits, payment tracker),
  The Party, Wedding Details, Rehearsal, The Big Day (schedules, processional, packing lists),
  Attire & Beauty, Photo & Film (shot list, family formals, notes for Rezia & Jamal), Venue,
  Food & Drink, Stationery (tracker + RSVP view), Guests (CSV export), Lodging, Seating
  (drag-and-drop tables fed from the guest list), Gifts, Bridal Shower.
- **Planning board**: To do / Working on / Done columns over the same checklists (and over the 19 sections), drag and drop on desktop, tap to move on mobile.
- **Your aesthetic**: on-device color extraction from mood board photos and image links, suggested palettes (from photos, light & airy, deep & moody) and aesthetic words. Free and private: nothing leaves the device.
- **Budget charts**: paid / still to pay / unallocated bar, and where the money goes by category.
- Mobile: collapsible blocks, one-line rows that expand to edit, bottom tab bar, jump links.
- Dashboard with countdown, progress, upcoming dates and payments. Print any section. Backup download.
- **Studio view** (`#/studio`) for Rezia & Jamal: every couple, wedding date, progress, guest count,
  and a shortcut to their shot list.
- **Wedding planners**: planners sign up with "I'm a wedding planner" and get a **My couples** page (like the Studio view, but only their own couples). They can send couples their invite link (`#/pro/CODE`; the couple taps Share) or set up a planner for a couple, who take it over with its invite link and become its owner. A linked planner sees and edits everything in that couple's planner, but cannot change who has access. Couples see and remove their planners in Settings & sharing. Up to 3 planners per couple.

## How it stays free
| Spark limit | How the app uses it |
|---|---|
| 50,000 reads / day | One document per couple. Opening the planner = 1 read; partner edits arrive as 1 read each. Mood board photos load only when a board is opened, once per visit. Studio view = 1 read per couple, only when opened. |
| 20,000 writes / day | Edits are batched: the app waits for a 2.5 s pause in typing, then writes all changed blocks in one write (max one write every 15 s while typing). An hour of planning is roughly 30–80 writes. |
| 1 GiB stored | A full planner is ~20–80 KB of text. Photos are resized in the browser to ~60–100 KB and capped at 60 per couple (~6 MB). 100 couples ≈ 0.6 GB worst case. |
| Hosting 10 GB / 360 MB per day | App is ~290 KB gzipped, cached for a year after first visit. |
| Auth | Email/password and Google sign-in are free (50k monthly users). |

Firestore's offline cache means the planner opens instantly and keeps working without signal; changes sync when back online.
Cloud Storage now needs the paid Blaze plan, so photos are stored as small Firestore documents instead.

## Paid access, free-access links and the sales page
- Signed-out visitors see the **sales pages**: couples at `#/`, wedding planners at `#/planners` (`src/pages/Sales.jsx`; words and prices in `src/sales-config.js`).
- Starting a planner, or a wedding-planner account, needs an **access record** (`access/{uid}`):
  bought through Stripe, given by a **free-access link** (`#/access/CODE`), or given to **existing users**.
  Opening, editing, joining a partner, claiming a planner a wedding planner set up, and accepting a
  planner's invite never need it. The rules enforce this (`npm run test:rules`).
- **Studio → Access & links** (`#/studio/access`): make links (couple or wedding planner, number of uses,
  expiry, switch off), see who has access and why, payments, and "Existing users keep access".
- **Trials for leads**: a link that gives "Couple trial" opens the planner for 3 days (editable), counted
  from when the lead uses it. Partners they invite share the same trial. When it ends the planner locks
  (`trialEndsAt`, enforced by the rules) with everything saved. **Booked: unlock** (on the Couples page or
  under People with access) takes the limit off the same login and planner; a normal free-access link does too.
- Payment service (`payments/`, Cloudflare Worker): `POST /checkout` (opens Stripe Checkout for the
  signed-in person) and `POST /webhook` (Stripe confirms payments, full refunds and cancelled yearly plans).
  It signs in to Firebase as its own account (`payments-service@…`), whose uid is the only one
  `isPaymentsBot()` in the rules lets write `access/` and `purchases/`. Tests: `npm run test:payments`.
  A one-time Stripe price gives lasting access; a recurring price works as a subscription automatically.
- "Existing users keep access" runs in the Studio itself: everyone in a couple's planner gets couple
  access, every wedding-planner account gets the planner plan.

### Payment service setup (one time, from the Mac)
1. Stripe: products "Wedding Planner for Couples" ($79 one-off) and "Wedding Planner for Planners"
   ($249 yearly). Put their price IDs in `payments/wrangler.toml`.
2. `cd payments && npm install && npx wrangler login && npx wrangler deploy`. Put the workers.dev URL
   in `PAYMENTS_URL` in `src/firebase-config.js`.
3. The service's own Firebase account: sign it up once with a random password (Identity Toolkit
   `accounts:signUp` with the web API key), store the password with `npx wrangler secret put BOT_PASSWORD`,
   and put its uid in `isPaymentsBot()` in `firestore.rules`.
4. Stripe secret key: copy it in Stripe → Developers → API keys, then `pbpaste | npx wrangler secret put STRIPE_SECRET_KEY`.
5. Stripe → Developers → Webhooks → add endpoint `<worker URL>/webhook` with events
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`,
   `customer.subscription.updated`, `customer.subscription.deleted`; copy its signing secret, then
   `pbpaste | npx wrangler secret put STRIPE_WEBHOOK_SECRET`.
6. Test card: `4242 4242 4242 4242`, any future date, any CVC. Going live: repeat 1, 4 and 5 in live mode.
7. Mood-board photos live in Cloudflare R2 (free up to 10 GB): enable R2 in the Cloudflare dashboard,
   then `npx wrangler r2 bucket create redjam-planner-photos` (bound as `IMAGES` in `wrangler.toml`).
   Older planners' in-database photos move there automatically the first time their mood board opens.

### Built to stay on free plans
- Studio pages load 25 couples / 50 people at a time ("Load more"; search a full email + Enter).
- Planner, Studio and wedding-planner pages load only when opened; voice loads when used.
- Photos are listed in the planner document (no extra reads); autosave batches edits (4 s pause, 20 s max).
- What only the paid Firebase plan (Blaze) lifts: 50k reads / 20k writes a day, and Gemini voice's
  shared free limit (about 40 people talking at the same moment; others get the simpler voice).

### Rollout order (so nobody is locked out)
Preview links share the live database and rules, so:
1. Set up the payment service (above) and deploy hosting to the **preview** channel.
2. Deploy the **rules** (`npx firebase-tools deploy --only firestore:rules`) and straight away open the
   preview's Studio → Access & links → **Give them access**. (Until then, only *starting a new planner*
   is blocked for people without an access record; everything else keeps working.)
3. Test a purchase on the preview with the test card, then deploy hosting live and press
   **Give them access** once more.

## Setup (one time)
1. In the [Firebase console](https://console.firebase.google.com): open your project (Spark plan is fine).
2. **Build → Authentication → Get started**: enable *Email/Password* and *Google*.
   Under *Settings → Authorized domains*, add your custom domain if you use one (e.g. `planner.reziaandjamal.com`).
3. **Build → Firestore Database → Create database** (production mode, a US region such as `nam5`).
4. **Project settings → Your apps → Add app → Web**. Copy the config into `src/firebase-config.js`.
5. Put the studio email(s) in **both** `src/firebase-config.js` (`STUDIO_EMAILS`) and `firestore.rules` (`isAdmin`).
   Studio accounts must have a verified email (Google sign-in is verified automatically).
6. Put your project ID in `.firebaserc`.

## Deploy
```bash
npm install
npm install -g firebase-tools
firebase login
npm run deploy        # builds, then deploys Hosting + Firestore rules
```
The app is then live at `https://<project-id>.web.app`. To use your own domain, add it under Hosting → Add custom domain.

## Local development
```bash
npm run emulators                      # terminal 1 (needs Java)
VITE_USE_EMULATORS=true npm run dev    # terminal 2 → http://localhost:5173
```

## Where things live
- `src/sections.js`: all planner content (sections, fields, checklists, questions). Edit text here.
- `src/lib/store.js`: loading, batched saving, invites, photo compression.
- `firestore.rules`: who can read and write what. Test with `npm run test:rules` (Firestore emulator, needs Java).
- `src/styles.css`: brand styling (Cormorant Garamond + Jost, #F5F2ED / #1A1918 / #72403E).
