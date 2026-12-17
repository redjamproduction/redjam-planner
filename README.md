# Rezia & Jamal · Couples Wedding Planner

A private planning app for couples who book REDJAM. Built from the "Client Wedding Planner"
Canva template (all 19 sections) and styled after reziaandjamal.com.

**Stack:** React + Vite, Firebase Authentication, Cloud Firestore, Firebase Hosting, and three small
Cloud Functions for payments (Stripe). Functions need the pay-as-you-go **Blaze** plan; at this size it
stays inside the free allowances, so set a budget alert and expect $0.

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
- Functions (`functions/index.js`): `createCheckout` (opens Stripe Checkout for the signed-in person),
  `stripeWebhook` (Stripe confirms payment, refunds and cancelled plans), `grandfather` (studio only).
  A one-time Stripe price gives lasting access; a recurring price works as a subscription automatically.

### Stripe + Blaze setup (one time)
1. Firebase console → ⚙ → Usage and billing → **Modify plan → Blaze**. Then **Budgets & alerts** → a $5 budget.
2. In Stripe (test mode first): **Product catalog → Add product** twice: "Planner for couples" ($79, **one-off** price)
   and "Planner for wedding planners" ($249, **yearly recurring** price). Copy each **price ID** (`price_…`).
3. Copy `functions/.env.example` to `functions/.env` and paste the two price IDs.
4. Stripe → Developers → API keys: copy the **secret key**. On the Mac, in the project folder:
   `npx firebase-tools functions:secrets:set STRIPE_SECRET_KEY` and paste it.
5. `npm --prefix functions install && npx firebase-tools deploy --only functions`. Note the
   `stripeWebhook` URL it prints.
6. Stripe → Developers → Webhooks → **Add endpoint** with that URL and these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`,
   `customer.subscription.updated`, `customer.subscription.deleted`. Copy its **signing secret** (`whsec_…`) and run
   `npx firebase-tools functions:secrets:set STRIPE_WEBHOOK_SECRET`, then deploy functions again.
7. Stripe → Settings → Emails: turn on receipts. Test with card `4242 4242 4242 4242`.
8. Going live later: repeat 2, 4 and 6 with live-mode keys and prices.

### Rollout order (so nobody is locked out)
1. Deploy functions (above).
2. Deploy hosting to the **preview** channel; in its Studio → Access & links press **Give them access**.
3. Deploy hosting **and** rules live (`npm run deploy`), then press **Give them access** once more,
   with the time set to just after the deploy, to catch anyone who signed up in between.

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
