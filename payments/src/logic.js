// Small pure helpers, kept apart so they can be tested on their own.

export function planFromSession(session) {
  return session?.metadata?.plan === 'planner' ? 'planner' : 'couple';
}

// A yearly plan keeps access while active, on trial, or while a payment is
// being retried. Cancelled, unpaid or expired ends it.
export function subscriptionActive(sub, type) {
  if (type === 'customer.subscription.deleted') return false;
  return ['active', 'trialing', 'past_due'].includes(sub?.status);
}

// Where people may come from and be sent back to: the live site, a preview
// link, local testing, or APP_URL (e.g. a custom domain).
export function safeReturnUrl(origin, appUrl, projectId) {
  const fallback = String(appUrl || '').replace(/\/+$/, '');
  if (!origin) return fallback;
  const esc = String(projectId || '').replace(/[^a-z0-9-]/g, '');
  const ours = new RegExp(`^https://${esc}(--[a-z0-9-]+)?\\.(web\\.app|firebaseapp\\.com)$`);
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  if ((esc && ours.test(origin)) || local.test(origin) || origin === fallback) return origin;
  return fallback;
}

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

// Stripe-Signature: t=timestamp,v1=hmac. Same check as Stripe's own libraries.
export async function verifyStripeSignature(payload, header, secret, toleranceSec = 300, now = Date.now()) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v]));
  const sigs = header.split(',').filter((p) => p.trim().startsWith('v1=')).map((p) => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(now / 1000 - t) > toleranceSec) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`)));
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
}
function timingSafeEqual(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
