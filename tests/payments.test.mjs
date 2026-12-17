// Payment service against the Auth + Firestore emulators, with a fake Stripe.
// Run with: npm run test:payments
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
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
  BOT_EMAIL: 'bot@x.com', BOT_PASSWORD: 'botpass123', FIRESTORE_URL: FS, AUTH_URL: AUTH, STRIPE_API: 'http://127.0.0.1:4999',
  FIREBASE_PROJECT_ID: P, FIREBASE_API_KEY: 'fake', APP_URL: 'https://redjam-planner.web.app',
  STRIPE_PRICE_COUPLE: 'price_couple', STRIPE_PRICE_PLANNER: 'price_planner', STRIPE_SECRET_KEY: 'sk_test', STRIPE_WEBHOOK_SECRET: 'whsec_test',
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
const nina = await signUp('nina@x.com');
// The payment service signs in as its own account, whose uid is in the rules,
// so these tests go through the real security rules.
const BOT = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').match(/request\.auth\.uid == '([^']+)'/)[1];
await fetch(`${AUTH}/v1/accounts:signUp`, { method: 'POST', headers: owner, body: JSON.stringify({ localId: BOT, email: 'bot@x.com', password: 'botpass123' }) });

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
// ── Mood-board photos (R2) ──
const bucket = new Map();
env.IMAGES = {
  put: async (k, body, o) => { bucket.set(k, { body: new Uint8Array(body), type: o?.httpMetadata?.contentType }); },
  get: async (k) => (bucket.has(k) ? { body: bucket.get(k).body, httpMetadata: { contentType: bucket.get(k).type } } : null),
  delete: async (k) => { bucket.delete(k); },
};
globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => {} } };
const img = (method, path, { token, body, type = 'image/jpeg', pid } = {}) => {
  const h = new Map(Object.entries({ origin: 'https://redjam-planner.web.app', 'content-type': type, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(pid ? { 'x-planner-id': pid } : {}) }));
  return worker.fetch({ url: `https://pay.test${path}`, method, headers: { get: (k) => h.get(k.toLowerCase()) ?? null }, arrayBuffer: async () => body || new ArrayBuffer(0) }, env);
};
const PID = 'plannerAbc123';
await fetch(`${FS}/v1/projects/${P}/databases/(default)/documents/planners?documentId=${PID}`, { method: 'POST', headers: owner, body: JSON.stringify({ fields: { members: { arrayValue: { values: [{ stringValue: nina.localId }] } }, ownerUid: { stringValue: nina.localId } } }) });
const otto = await signUp('otto@x.com');
await test('photos: only people in the planner can add them; anyone with the address can view', async () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]).buffer;
  assert.equal((await img('POST', '/img', { body: jpeg, pid: PID })).status, 401);
  assert.equal((await img('POST', '/img', { token: otto.idToken, body: jpeg, pid: PID })).status, 403);
  assert.equal((await img('POST', '/img', { token: nina.idToken, body: jpeg, pid: PID, type: 'text/html' })).status, 400);
  assert.equal((await img('POST', '/img', { token: nina.idToken, body: new ArrayBuffer(500 * 1024), pid: PID })).status, 413);
  const r = await img('POST', '/img', { token: nina.idToken, body: jpeg, pid: PID });
  const { id, url } = await r.json();
  assert.equal(r.status, 200);
  assert.match(id, /^[a-f0-9]{32}\.jpg$/);
  assert.equal(url, `https://pay.test/img/${PID}/${id}`);
  const got = await img('GET', `/img/${PID}/${id}`);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('access-control-allow-origin'), '*');
  assert.equal(got.headers.get('content-type'), 'image/jpeg');
  assert.equal(new Uint8Array(await got.arrayBuffer())[0], 0xff);
  assert.equal((await img('DELETE', `/img/${PID}/${id}`, { token: otto.idToken })).status, 403);
  assert.equal((await img('DELETE', `/img/${PID}/${id}`, { token: nina.idToken })).status, 200);
  assert.equal((await img('GET', `/img/${PID}/${id}`)).status, 404);
});
stripe.close();
console.log(`${passed} payment tests passed`);
