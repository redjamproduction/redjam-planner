// Unit tests for the payment service (no network). Run: npm test (in payments/)
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { planFromSession, subscriptionActive, safeReturnUrl, verifyStripeSignature } from './src/logic.js';

assert.equal(planFromSession({ metadata: { plan: 'planner' } }), 'planner');
assert.equal(planFromSession({}), 'couple');
assert.equal(subscriptionActive({ status: 'active' }, 'customer.subscription.updated'), true);
assert.equal(subscriptionActive({ status: 'past_due' }, 'customer.subscription.updated'), true);
assert.equal(subscriptionActive({ status: 'canceled' }, 'customer.subscription.updated'), false);
assert.equal(subscriptionActive({ status: 'active' }, 'customer.subscription.deleted'), false);

const app = 'https://redjam-planner.web.app';
assert.equal(safeReturnUrl(app, app, 'redjam-planner'), app);
assert.equal(safeReturnUrl('https://redjam-planner--preview-xfp194w8.web.app', app, 'redjam-planner'), 'https://redjam-planner--preview-xfp194w8.web.app');
assert.equal(safeReturnUrl('http://localhost:5173', app, 'redjam-planner'), 'http://localhost:5173');
assert.equal(safeReturnUrl('https://evil.example', app, 'redjam-planner'), app);
assert.equal(safeReturnUrl('https://redjam-planner.web.app.evil.com', app, 'redjam-planner'), app);

// Stripe signatures, made the way Stripe makes them.
const secret = 'whsec_test';
const payload = '{"id":"evt_1"}';
const t = Math.floor(Date.now() / 1000);
const sig = (ts, body = payload, key = secret) => createHmac('sha256', key).update(`${ts}.${body}`).digest('hex');
assert.equal(await verifyStripeSignature(payload, `t=${t},v1=${sig(t)}`, secret), true);
assert.equal(await verifyStripeSignature(payload, `t=${t},v0=abc,v1=${sig(t)}`, secret), true);
assert.equal(await verifyStripeSignature(payload, `t=${t},v1=${sig(t, payload, 'whsec_other')}`, secret), false);
assert.equal(await verifyStripeSignature('{"id":"evt_2"}', `t=${t},v1=${sig(t)}`, secret), false);
assert.equal(await verifyStripeSignature(payload, `t=${t - 1000},v1=${sig(t - 1000)}`, secret), false, 'old events refused');
assert.equal(await verifyStripeSignature(payload, null, secret), false);

// The service signs in as its own account and uses that token for Firestore.
let signIns = 0;
globalThis.fetch = async (url, init) => {
  if (String(url).includes('accounts:signInWithPassword')) { signIns++; assert.equal(JSON.parse(init.body).password, 'pw'); return new Response(JSON.stringify({ idToken: 'tok', expiresIn: '3600' })); }
  assert.equal(init.headers.authorization, 'Bearer tok');
  return new Response(JSON.stringify({ fields: { active: { booleanValue: true }, plan: { stringValue: 'couple' } } }));
};
const { Firestore } = await import('./src/firestore.js');
const fs = new Firestore({ FIREBASE_PROJECT_ID: 'redjam-planner', FIREBASE_API_KEY: 'k', BOT_EMAIL: 'b@x', BOT_PASSWORD: 'pw' });
assert.deepEqual(await fs.get('access/u1'), { active: true, plan: 'couple' });
await fs.get('access/u2');
assert.equal(signIns, 1, 'signs in once and reuses the token');
console.log('payments unit tests passed');
