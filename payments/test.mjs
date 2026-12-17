// Unit tests for the payment service (no network). Run: npm test (in payments/)
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, createVerify } from 'node:crypto';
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

// Service-account sign-in: the JWT we send Google verifies with the key.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const sa = { client_email: 'svc@redjam-planner.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
let sent;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith('https://oauth2.googleapis.com/token')) { sent = new URLSearchParams(init.body).get('assertion'); return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 })); }
  assert.equal(init.headers.authorization, 'Bearer tok');
  return new Response(JSON.stringify({ fields: { active: { booleanValue: true }, plan: { stringValue: 'couple' } } }));
};
const { Firestore } = await import('./src/firestore.js');
const got = await new Firestore({ FIREBASE_PROJECT_ID: 'redjam-planner', GOOGLE_SERVICE_ACCOUNT: JSON.stringify(sa) }).get('access/u1');
assert.deepEqual(got, { active: true, plan: 'couple' });
const [h, c, s] = sent.split('.');
const v = createVerify('RSA-SHA256'); v.update(`${h}.${c}`);
assert.equal(v.verify(publicKey, Buffer.from(s, 'base64url')), true);
assert.equal(JSON.parse(Buffer.from(c, 'base64url')).iss, sa.client_email);
console.log('payments unit tests passed');
