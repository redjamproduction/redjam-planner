// Payment service against the Auth + Firestore emulators, with a fake Stripe.
// Run with: npm run test:payments
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import worker from '../payments/src/index.js';

const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com';
const FS = 'http://127.0.0.1:8080';
const P = 'demo-redjam';

// Fake Stripe: prices and checkout sessions.
let lastSession;
const stripe = createServer((req, res) => {
  let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url.startsWith('/v1/prices/price_couple')) return res.end(JSON.stringify({ id: 'price_couple', type: 'one_time' }));
    if (req.url.startsWith('/v1/prices/price_planner')) return res.end(JSON.stringify({ id: 'price_planner', type: 'recurring' }));
    if (req.url === '/v1/checkout/sessions') { lastSession = new URLSearchParams(body); return res.end(JSON.stringify({ id: 'cs_1', url: 'https://checkout.stripe.test/cs_1' })); }
    res.statusCode = 404; res.end('{}');
  });
}).listen(4999);

const env = {
  EMULATOR: 'true', FIRESTORE_URL: FS, AUTH_URL: AUTH, STRIPE_API: 'http://127.0.0.1:4999',
  FIREBASE_PROJECT_ID: P, FIREBASE_API_KEY: 'fake', APP_URL: 'https://redjam-planner.web.app',
  STRIPE_PRICE_COUPLE: 'price_couple', STRIPE_PRICE_PLANNER: 'price_planner', STRIPE_SECRET_KEY: 'sk_test', STRIPE_WEBHOOK_SECRET: 'whsec_test',
  STUDIO_EMAILS: 'hello@redjamproduction.com',
};
const owner = { authorization: 'Bearer owner', 'content-type': 'application/json' };
const plain = { 'content-type': 'application/json' };
// A plain request object (Node's Request drops the Origin header, which the Worker reads).
const call = (path, { token, body, origin = 'https://redjam-planner.web.app', headers = {}, raw } = {}) => {
  const h = new Map(Object.entries({ origin, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }));
  const text = raw ?? JSON.stringify(body || {});
  return worker.fetch({ url: `https://pay.test${path}`, method: 'POST', headers: { get: (k) => h.get(k.toLowerCase()) ?? null }, text: async () => text, json: async () => JSON.parse(text) }, env);
};
const signUp = async (email) => (await (await fetch(`${AUTH}/v1/accounts:signUp?key=fake`, { method: 'POST', headers: plain, body: JSON.stringify({ email, password: 'secret123', returnSecureToken: true }) })).json());
const access = async (uid) => { const r = await fetch(`${FS}/v1/projects/${P}/databases/(default)/documents/access/${uid}`, { headers: owner }); return r.ok ? (await r.json()).fields : null; };
const hook = (event) => { const payload = JSON.stringify(event); const t = Math.floor(Date.now() / 1000); const s = createHmac('sha256', 'whsec_test').update(`${t}.${payload}`).digest('hex'); return call('/webhook', { raw: payload, headers: { 'stripe-signature': `t=${t},v1=${s}` } }); };

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log(`  ok  ${name}`); } catch (e) { console.error(`  FAIL ${name}\n`, e); process.exitCode = 1; } };

await fetch(`${FS}/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${P}/accounts`, { method: 'DELETE' });
const old = await signUp('old@x.com');
const oldPro = await signUp('oldpro@x.com');
await fetch(`${FS}/v1/projects/${P}/databases/(default)/documents/users/${oldPro.localId}`, { method: 'PATCH', headers: owner, body: JSON.stringify({ fields: { role: { stringValue: 'planner' } } }) });
await new Promise((r) => setTimeout(r, 20));
const cutoff = new Date().toISOString();
await new Promise((r) => setTimeout(r, 20));
const nina = await signUp('nina@x.com');
const studio = await signUp('hello@redjamproduction.com');
await fetch(`${AUTH}/v1/projects/${P}/accounts:update`, { method: 'POST', headers: owner, body: JSON.stringify({ localId: studio.localId, emailVerified: true }) });

await test('checkout needs a signed-in person', async () => {
  assert.equal((await call('/checkout', { body: { plan: 'couple' } })).status, 401);
  assert.equal((await call('/checkout', { token: 'junk', body: { plan: 'couple' } })).status, 401);
});
await test('couple checkout: one-time payment tied to the account, back to the same site', async () => {
  const r = await call('/checkout', { token: nina.idToken, body: { plan: 'couple' }, origin: 'https://demo-redjam--preview-abc.web.app' });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.equal(body.url, 'https://checkout.stripe.test/cs_1');
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://demo-redjam--preview-abc.web.app');
  assert.equal(lastSession.get('mode'), 'payment');
  assert.equal(lastSession.get('client_reference_id'), nina.localId);
  assert.equal(lastSession.get('metadata[plan]'), 'couple');
  assert.equal(lastSession.get('payment_intent_data[metadata][uid]'), nina.localId);
  assert.equal(lastSession.get('success_url'), 'https://demo-redjam--preview-abc.web.app/#/welcome');
});
await test('planner checkout is a yearly subscription; strange sites get no CORS and go home', async () => {
  const r = await call('/checkout', { token: nina.idToken, body: { plan: 'planner' }, origin: 'https://evil.example' });
  assert.equal(r.headers.get('access-control-allow-origin'), null);
  assert.equal(lastSession.get('mode'), 'subscription');
  assert.equal(lastSession.get('subscription_data[metadata][plan]'), 'planner');
  assert.equal(lastSession.get('success_url'), 'https://redjam-planner.web.app/#/welcome');
});
await test('forged webhook refused', async () => {
  const r = await call('/webhook', { raw: '{"type":"checkout.session.completed"}', headers: { 'stripe-signature': 't=1,v1=bad' } });
  assert.equal(r.status, 400);
  assert.equal(await access(nina.localId), null);
});
await test('payment switches access on; refund switches it off', async () => {
  assert.equal((await hook({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: 'cs_1', payment_status: 'paid', client_reference_id: nina.localId, metadata: { plan: 'couple' }, customer: 'cus_1', payment_intent: 'pi_1', amount_total: 7900, currency: 'usd', mode: 'payment', customer_details: { email: 'nina@x.com' } } } })).status, 200);
  let a = await access(nina.localId);
  assert.equal(a.active.booleanValue, true); assert.equal(a.plan.stringValue, 'couple'); assert.equal(a.source.stringValue, 'purchase');
  const again = await call('/checkout', { token: nina.idToken, body: { plan: 'couple' } });
  assert.deepEqual(await again.json(), { already: true });
  await hook({ id: 'evt_2', type: 'charge.refunded', data: { object: { id: 'ch_1', refunded: true, payment_intent: 'pi_1' } } });
  a = await access(nina.localId);
  assert.equal(a.active.booleanValue, false);
});
await test('unpaid (bank still processing) does nothing yet', async () => {
  const u = await signUp('bank@x.com');
  await hook({ id: 'evt_3', type: 'checkout.session.completed', data: { object: { id: 'cs_2', payment_status: 'unpaid', client_reference_id: u.localId, metadata: { plan: 'couple' } } } });
  assert.equal(await access(u.localId), null);
});
await test('planner subscription: on when paid, off when cancelled', async () => {
  const u = await signUp('pro@x.com');
  await hook({ id: 'evt_4', type: 'checkout.session.completed', data: { object: { id: 'cs_3', payment_status: 'paid', client_reference_id: u.localId, metadata: { plan: 'planner' }, subscription: 'sub_1', mode: 'subscription' } } });
  assert.equal((await access(u.localId)).plan.stringValue, 'planner');
  await hook({ id: 'evt_5', type: 'customer.subscription.updated', data: { object: { id: 'sub_1', status: 'past_due' } } });
  assert.equal((await access(u.localId)).active.booleanValue, true);
  await hook({ id: 'evt_6', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', status: 'canceled' } } });
  assert.equal((await access(u.localId)).active.booleanValue, false);
});
await test('grandfather: studio only, accounts made before the cutoff, planners get planner', async () => {
  assert.equal((await call('/grandfather', { token: old.idToken, body: {} })).status, 403);
  const tok = (await (await fetch(`${AUTH}/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: plain, body: JSON.stringify({ email: 'hello@redjamproduction.com', password: 'secret123', returnSecureToken: true }) })).json()).idToken;
  const r = await call('/grandfather', { token: tok, body: { before: cutoff } });
  assert.deepEqual(await r.json(), { checked: 2, given: 2, skipped: 0 });
  assert.equal((await access(old.localId)).plan.stringValue, 'couple');
  assert.equal((await access(oldPro.localId)).plan.stringValue, 'planner');
  assert.equal(await access(studio.localId), null);
  const r2 = await call('/grandfather', { token: tok, body: { before: cutoff } });
  assert.deepEqual(await r2.json(), { checked: 2, given: 0, skipped: 2 });
});
stripe.close();
console.log(`${passed} payment tests passed`);
