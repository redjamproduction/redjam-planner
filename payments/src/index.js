// The planner's payment service (a free Cloudflare Worker, so Firebase can
// stay on the free Spark plan). Routes:
//   POST /checkout     a signed-in person asks to buy a plan → Stripe Checkout page
//   POST /webhook      Stripe says a payment finished, was refunded, or a plan ended
//                      → switch access/{uid} on or off in Firestore
//   POST /img          a couple (or their planner) adds a mood-board photo → R2
//   GET  /img/PID/ID   shows a photo (public, unguessable address, cached)
//   DELETE /img/PID/ID removes a photo
// The website never sees the Stripe secret key or the service's own password.
import { planFromSession, subscriptionActive, safeReturnUrl, verifyStripeSignature } from './logic.js';
import { Firestore } from './firestore.js';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('origin') || '';
    const cors = corsHeaders(origin, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      if (req.method === 'POST' && url.pathname === '/webhook') return await webhook(req, env);
      if (req.method === 'POST' && url.pathname === '/checkout') return json(await checkout(req, env, origin), 200, cors);
      if (url.pathname.startsWith('/img')) return await images(req, env, url, cors);
      if (req.method === 'GET' && url.pathname === '/') return new Response('ok');
      return new Response('Not found', { status: 404 });
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error(e);
      return json({ error: e.expose ? e.message : 'Something went wrong. Please try again.' }, status, cors);
    }
  },
};

const fail = (status, message) => Object.assign(new Error(message), { status, expose: true });
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function corsHeaders(origin, env) {
  const ok = origin && safeReturnUrl(origin, env.APP_URL, env.FIREBASE_PROJECT_ID) === origin;
  return ok ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, content-type, x-planner-id', 'access-control-allow-methods': 'POST, DELETE, OPTIONS', vary: 'origin' } : {};
}

// Who is calling: checks the Firebase sign-in token with Google.
async function caller(req, env) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw fail(401, 'Please sign in first.');
  const base = env.AUTH_URL || 'https://identitytoolkit.googleapis.com';
  const r = await fetch(`${base}/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: token }),
  });
  const u = r.ok ? (await r.json()).users?.[0] : null;
  if (!u?.localId) throw fail(401, 'Please sign in again.');
  return { uid: u.localId, email: (u.email || '').toLowerCase(), emailVerified: !!u.emailVerified };
}

// ── Stripe API (plain fetch, no SDK) ──────────────────────────
function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out); else out.append(key, String(v));
  }
  return out;
}
async function stripe(env, method, path, body) {
  const r = await fetch(`${env.STRIPE_API || 'https://api.stripe.com'}/v1/${path}`, {
    method, headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: body ? form(body) : undefined,
  });
  const data = await r.json();
  if (!r.ok) { console.error('Stripe', path, data?.error?.message); throw new Error(`Stripe ${path} failed`); }
  return data;
}

// ── Buy ────────────────────────────────────────────────────────
async function checkout(req, env, origin) {
  const who = await caller(req, env);
  const { plan: want } = await req.json().catch(() => ({}));
  const plan = want === 'planner' ? 'planner' : 'couple';
  const db = new Firestore(env);
  const current = await db.get(`access/${who.uid}`);
  if (current?.active && (current.plan === 'planner' || plan === 'couple')) return { already: true };
  const priceId = plan === 'planner' ? env.STRIPE_PRICE_PLANNER : env.STRIPE_PRICE_COUPLE;
  if (!priceId || !priceId.startsWith('price_') || priceId.includes('REPLACE')) throw fail(412, 'Buying is not set up yet. Please try again soon.');
  const price = await stripe(env, 'GET', `prices/${priceId}`);
  const mode = price.type === 'recurring' ? 'subscription' : 'payment';
  const base = safeReturnUrl(origin, env.APP_URL, env.FIREBASE_PROJECT_ID);
  const meta = { uid: who.uid, plan };
  const session = await stripe(env, 'POST', 'checkout/sessions', {
    mode,
    line_items: [{ price: priceId, quantity: 1 }],
    client_reference_id: who.uid,
    ...(current?.stripeCustomer ? { customer: current.stripeCustomer } : { customer_email: who.email || undefined }),
    ...(mode === 'payment' && !current?.stripeCustomer ? { customer_creation: 'always' } : {}),
    metadata: meta,
    ...(mode === 'subscription' ? { subscription_data: { metadata: meta } } : { payment_intent_data: { metadata: meta } }),
    allow_promotion_codes: 'true',
    success_url: `${base}/#/welcome`,
    cancel_url: `${base}/#/`,
  });
  return { url: session.url };
}

// ── Stripe tells us what happened ─────────────────────────────
async function webhook(req, env) {
  const payload = await req.text();
  const ok = await verifyStripeSignature(payload, req.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return new Response('Bad signature', { status: 400 });
  const event = JSON.parse(payload);
  try {
    await handle(event, new Firestore(env));
  } catch (e) {
    // A 500 makes Stripe retry later, so a hiccup never loses a purchase.
    console.error('Webhook failed', event.type, event.id, e);
    return new Response('Try again', { status: 500 });
  }
  return json({ received: true });
}

export async function handle(event, db) {
  const o = event.data.object;
  const now = new Date();
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      if (o.payment_status !== 'paid' && o.payment_status !== 'no_payment_required') return; // bank payments finish later
      const uid = o.client_reference_id || o.metadata?.uid || '';
      const plan = planFromSession(o);
      const email = o.customer_details?.email || o.customer_email || '';
      await db.set(`purchases/${o.id}`, {
        uid, plan, email, amount: o.amount_total ?? null, currency: o.currency || '', mode: o.mode || '',
        customer: o.customer || '', subscription: o.subscription || '', paymentIntent: o.payment_intent || '',
        livemode: !!o.livemode, at: now,
      });
      if (!uid) return;
      const cur = await db.get(`access/${uid}`);
      // Never move someone down (a planner who also buys the couple plan stays a planner).
      const keepPlanner = cur?.active && cur.plan === 'planner' && plan === 'couple';
      await db.merge(`access/${uid}`, {
        active: true, plan: keepPlanner ? 'planner' : plan, source: 'purchase', email,
        stripeCustomer: o.customer || cur?.stripeCustomer || '', sessionId: o.id,
        paymentIntent: o.payment_intent || '', subscription: o.subscription || '', at: now,
      });
      return;
    }
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const hit = await db.findOne('access', 'subscription', o.id);
      if (hit) await db.merge(hit, { active: subscriptionActive(o, event.type), subscriptionStatus: o.status || '', changedAt: now });
      return;
    }
    case 'charge.refunded': {
      if (!o.refunded || !o.payment_intent) return; // only a full refund ends access
      const hit = await db.findOne('access', 'paymentIntent', o.payment_intent);
      if (hit) await db.merge(hit, { active: false, refunded: true, changedAt: now });
      return;
    }
    default:
  }
}

// ── Mood-board photos (Cloudflare R2, free up to 10 GB) ─────────
// Photos are resized in the browser first (max ~140 KB). Only people who can
// open the couple's planner can add or remove its photos: we ask Firestore
// for the planner AS THEM, so the planner's own security rules decide.
const MAX_PHOTO = 400 * 1024;
const PHOTO_ID = /^[A-Za-z0-9_-]{6,40}$/;
async function canEditPlanner(req, env, pid) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw fail(401, 'Please sign in first.');
  if (!PHOTO_ID.test(pid)) throw fail(400, 'Unknown planner.');
  const base = env.FIRESTORE_URL || 'https://firestore.googleapis.com';
  const r = await fetch(`${base}/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/planners/${pid}?mask.fieldPaths=ownerUid`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (r.status === 401) throw fail(401, 'Please sign in again.');
  if (!r.ok) throw fail(403, 'You can’t change this planner’s photos.');
}
function newPhotoId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function images(req, env, url, cors) {
  if (!env.IMAGES) throw fail(503, 'Photo storage is not set up yet.');
  const parts = url.pathname.split('/').filter(Boolean); // ['img', pid, id.jpg]
  if (req.method === 'GET' && parts.length === 3) {
    const cache = caches.default;
    const hit = await cache.match(req);
    if (hit) return hit;
    const obj = await env.IMAGES.get(`${parts[1]}/${parts[2]}`);
    if (!obj) return new Response('Not found', { status: 404, headers: { 'access-control-allow-origin': '*' } });
    const res = new Response(obj.body, {
      headers: {
        'content-type': obj.httpMetadata?.contentType || 'image/jpeg',
        'cache-control': 'public, max-age=31536000, immutable',
        'access-control-allow-origin': '*', // lets the app read colours from the photo
      },
    });
    await cache.put(req, res.clone());
    return res;
  }
  if (req.method === 'POST' && parts.length === 1) {
    const pid = req.headers.get('x-planner-id') || '';
    await canEditPlanner(req, env, pid);
    const type = (req.headers.get('content-type') || '').split(';')[0];
    if (!['image/jpeg', 'image/webp', 'image/png'].includes(type)) throw fail(400, 'Please upload a photo.');
    const body = await req.arrayBuffer();
    if (!body.byteLength || body.byteLength > MAX_PHOTO) throw fail(413, 'That photo is too large.');
    const id = `${newPhotoId()}.${type === 'image/jpeg' ? 'jpg' : type.split('/')[1]}`;
    await env.IMAGES.put(`${pid}/${id}`, body, { httpMetadata: { contentType: type } });
    return json({ id, url: `${url.origin}/img/${pid}/${id}` }, 200, cors);
  }
  if (req.method === 'DELETE' && parts.length === 3) {
    await canEditPlanner(req, env, parts[1]);
    if (!/^[a-f0-9]{32}\.(jpg|webp|png)$/.test(parts[2])) throw fail(400, 'Unknown photo.');
    await env.IMAGES.delete(`${parts[1]}/${parts[2]}`);
    await caches.default.delete(new Request(`${url.origin}/img/${parts[1]}/${parts[2]}`));
    return json({ ok: true }, 200, cors);
  }
  return new Response('Not found', { status: 404 });
}
