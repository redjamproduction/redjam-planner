// Server side of paid access. Three functions:
//   createCheckout   - a signed-in person asks to buy a plan; returns a Stripe Checkout page.
//   stripeWebhook    - Stripe tells us a payment finished (or a refund / cancelled plan);
//                      we switch access/{uid} on or off. Signed by Stripe, so it can't be faked.
//   grandfather      - studio only: gives access to every account made before a date.
// The website never sees the Stripe secret key.
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import Stripe from 'stripe';
import { planFromEvent, subscriptionActive, safeReturnUrl } from './logic.js';

initializeApp();
const db = getFirestore();

const STRIPE_SECRET_KEY = defineSecret('STRIPE_SECRET_KEY');
const STRIPE_WEBHOOK_SECRET = defineSecret('STRIPE_WEBHOOK_SECRET');
const PRICE_COUPLE = defineString('STRIPE_PRICE_COUPLE');
const PRICE_PLANNER = defineString('STRIPE_PRICE_PLANNER');
const APP_URL = defineString('APP_URL', { default: 'https://redjam-planner.web.app' });

// Must match STUDIO_EMAILS in src/firebase-config.js and isAdmin() in firestore.rules.
const STUDIO_EMAILS = ['hello@redjamproduction.com'];
const isStudio = (token) => !!token?.email && token.email_verified === true && STUDIO_EMAILS.includes(token.email.toLowerCase());

const stripeClient = () => new Stripe(STRIPE_SECRET_KEY.value());
const accessRef = (uid) => db.doc(`access/${uid}`);

// ── Buy ────────────────────────────────────────────────────────
export const createCheckout = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Please sign in first.');
  const plan = req.data?.plan === 'planner' ? 'planner' : 'couple';
  const uid = req.auth.uid;
  const current = (await accessRef(uid).get()).data();
  if (current?.active && (current.plan === 'planner' || plan === 'couple')) return { already: true };

  const priceId = plan === 'planner' ? PRICE_PLANNER.value() : PRICE_COUPLE.value();
  if (!priceId || !priceId.startsWith('price_')) throw new HttpsError('failed-precondition', 'Buying is not set up yet (no Stripe price for this plan).');

  const stripe = stripeClient();
  const price = await stripe.prices.retrieve(priceId);
  const mode = price.type === 'recurring' ? 'subscription' : 'payment';
  const base = safeReturnUrl(req.rawRequest?.headers?.origin, APP_URL.value(), process.env.GCLOUD_PROJECT);
  const meta = { uid, plan };
  const session = await stripe.checkout.sessions.create({
    mode,
    line_items: [{ price: priceId, quantity: 1 }],
    client_reference_id: uid,
    ...(current?.stripeCustomer ? { customer: current.stripeCustomer } : { customer_email: req.auth.token.email || undefined }),
    ...(mode === 'payment' && !current?.stripeCustomer ? { customer_creation: 'always' } : {}),
    metadata: meta,
    ...(mode === 'subscription' ? { subscription_data: { metadata: meta } } : { payment_intent_data: { metadata: meta } }),
    allow_promotion_codes: true,
    success_url: `${base}/#/welcome`,
    cancel_url: `${base}/#/`,
  });
  return { url: session.url };
});

// ── Stripe tells us what happened ─────────────────────────────
export const stripeWebhook = onRequest({ secrets: [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET] }, async (req, res) => {
  let event;
  try {
    event = stripeClient().webhooks.constructEvent(req.rawBody, req.headers['stripe-signature'], STRIPE_WEBHOOK_SECRET.value());
  } catch (e) {
    logger.warn('Stripe signature check failed', e.message);
    res.status(400).send('Bad signature');
    return;
  }
  try {
    await handle(event);
    res.json({ received: true });
  } catch (e) {
    // A 500 makes Stripe retry later, so a hiccup never loses a purchase.
    logger.error('Webhook failed', event.type, event.id, e);
    res.status(500).send('Try again');
  }
});

async function handle(event) {
  const o = event.data.object;
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      if (o.payment_status !== 'paid' && o.payment_status !== 'no_payment_required') return; // bank payments finish later
      const uid = o.client_reference_id || o.metadata?.uid;
      const plan = planFromEvent(o);
      const email = o.customer_details?.email || o.customer_email || '';
      await db.doc(`purchases/${o.id}`).set({
        uid: uid || '', plan, email, amount: o.amount_total ?? null, currency: o.currency || '',
        mode: o.mode, customer: o.customer || '', subscription: o.subscription || '', paymentIntent: o.payment_intent || '',
        livemode: !!o.livemode, at: FieldValue.serverTimestamp(),
      }, { merge: true });
      if (!uid) { logger.warn('Paid checkout with no account attached', o.id, email); return; }
      const ref = accessRef(uid);
      await db.runTransaction(async (t) => {
        const cur = (await t.get(ref)).data();
        // Never move someone down (a planner who also buys the couple plan keeps planner).
        const keepPlanner = cur?.active && cur.plan === 'planner' && plan === 'couple';
        t.set(ref, {
          active: true, plan: keepPlanner ? 'planner' : plan, source: 'purchase', email,
          stripeCustomer: o.customer || cur?.stripeCustomer || '',
          sessionId: o.id, paymentIntent: o.payment_intent || '', subscription: o.subscription || '',
          at: FieldValue.serverTimestamp(),
        }, { merge: true });
      });
      return;
    }
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const snap = await db.collection('access').where('subscription', '==', o.id).limit(1).get();
      if (snap.empty) return;
      await snap.docs[0].ref.update({ active: subscriptionActive(o, event.type), subscriptionStatus: o.status, changedAt: FieldValue.serverTimestamp() });
      return;
    }
    case 'charge.refunded': {
      if (!o.refunded || !o.payment_intent) return; // only a full refund ends access
      const snap = await db.collection('access').where('paymentIntent', '==', o.payment_intent).limit(1).get();
      if (snap.empty) return;
      await snap.docs[0].ref.update({ active: false, refunded: true, changedAt: FieldValue.serverTimestamp() });
      return;
    }
    default:
  }
}

// ── Existing users keep access ────────────────────────────────
// Studio only. Gives a 'couple' (or 'planner', for wedding-planner accounts)
// access record to every account created before `before`, unless they
// already have one. Safe to run more than once.
export const grandfather = onCall({ timeoutSeconds: 300 }, async (req) => {
  if (!isStudio(req.auth?.token)) throw new HttpsError('permission-denied', 'Studio only.');
  const before = req.data?.before ? Date.parse(req.data.before) : Date.now();
  if (Number.isNaN(before)) throw new HttpsError('invalid-argument', 'Bad date.');
  const planners = new Set((await db.collection('users').where('role', '==', 'planner').get()).docs.map((d) => d.id));
  const writer = db.bulkWriter();
  let checked = 0; let given = 0; let skipped = 0;
  let pageToken;
  do {
    const page = await getAuth().listUsers(1000, pageToken);
    pageToken = page.pageToken;
    const users = page.users.filter((u) => Date.parse(u.metadata.creationTime) < before);
    checked += users.length;
    const refs = users.map((u) => accessRef(u.uid));
    const docs = refs.length ? await db.getAll(...refs) : [];
    docs.forEach((d, i) => {
      if (d.exists) { skipped++; return; }
      const u = users[i];
      given++;
      writer.create(d.ref, { active: true, plan: planners.has(u.uid) ? 'planner' : 'couple', source: 'existing', email: u.email || '', at: FieldValue.serverTimestamp() });
    });
  } while (pageToken);
  await writer.close();
  return { checked, given, skipped };
});
