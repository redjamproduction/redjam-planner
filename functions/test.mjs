import assert from 'node:assert/strict';
import { planFromEvent, subscriptionActive, safeReturnUrl } from './logic.js';

assert.equal(planFromEvent({ metadata: { plan: 'planner' } }), 'planner');
assert.equal(planFromEvent({ metadata: { plan: 'x' } }), 'couple');
assert.equal(planFromEvent({}), 'couple');

assert.equal(subscriptionActive({ status: 'active' }, 'customer.subscription.updated'), true);
assert.equal(subscriptionActive({ status: 'past_due' }, 'customer.subscription.updated'), true);
assert.equal(subscriptionActive({ status: 'canceled' }, 'customer.subscription.updated'), false);
assert.equal(subscriptionActive({ status: 'active' }, 'customer.subscription.deleted'), false);

const app = 'https://redjam-planner.web.app';
assert.equal(safeReturnUrl('https://redjam-planner.web.app', app, 'redjam-planner'), app);
assert.equal(safeReturnUrl('https://redjam-planner--preview-xfp194w8.web.app', app, 'redjam-planner'), 'https://redjam-planner--preview-xfp194w8.web.app');
assert.equal(safeReturnUrl('http://localhost:5173', app, 'redjam-planner'), 'http://localhost:5173');
assert.equal(safeReturnUrl('https://evil.example', app, 'redjam-planner'), app);
assert.equal(safeReturnUrl('https://redjam-planner.web.app.evil.com', app, 'redjam-planner'), app);
assert.equal(safeReturnUrl(undefined, `${app}/`, 'redjam-planner'), app);
console.log('functions logic tests passed');
