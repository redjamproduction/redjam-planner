// Small pure helpers, kept apart so they can be tested without Stripe or Firebase.

export function planFromEvent(session) {
  return session?.metadata?.plan === 'planner' ? 'planner' : 'couple';
}

// A subscription keeps access while it's active, on trial, or a payment is
// being retried. Cancelled, unpaid or expired ends it.
export function subscriptionActive(sub, type) {
  if (type === 'customer.subscription.deleted') return false;
  return ['active', 'trialing', 'past_due'].includes(sub?.status);
}

// Where Stripe sends people back to: the site they came from if it's ours
// (live, a preview link, or local testing), otherwise the main app address.
export function safeReturnUrl(origin, appUrl, projectId) {
  const fallback = String(appUrl || '').replace(/\/+$/, '');
  if (!origin) return fallback;
  const esc = String(projectId || '').replace(/[^a-z0-9-]/g, '');
  const ours = new RegExp(`^https://${esc}(--[a-z0-9-]+)?\\.(web\\.app|firebaseapp\\.com)$`);
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
  if ((esc && ours.test(origin)) || local.test(origin) || origin === fallback) return origin;
  return fallback;
}
