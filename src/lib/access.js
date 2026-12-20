// Access: who may start a new planner (or a wedding-planner account).
// access/{uid} = { active, plan: 'couple' | 'planner', source: 'purchase' | 'invite' | 'existing' | 'studio', ... }
// Written by the Stripe payment function, by the studio, or by the person
// while redeeming a free-access link (#/access/CODE). See firestore.rules.
import {
  collection, doc, getDoc, getDocs, increment, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, startAfter, Timestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { PAYMENTS_URL } from '../firebase-config.js';

// Calls the payment service as the signed-in person.
async function pay(path, body) {
  if (!PAYMENTS_URL) throw Object.assign(new Error('Buying is not set up yet. Please try again soon.'), { expose: true });
  const token = await auth.currentUser.getIdToken();
  const r = await fetch(`${PAYMENTS_URL.replace(/\/+$/, '')}${path}`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { expose: !!data.error });
  return data;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => CODE_CHARS[n % CODE_CHARS.length]).join('');
export const cleanCode = (raw) => String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

// Live: undefined while loading, null when none, otherwise the record.
export function watchAccess(uid, cb) {
  return onSnapshot(doc(db, 'access', uid), (s) => cb(s.exists() ? s.data() : null), () => cb(null));
}
export const isActive = (a) => !!a?.active;
export const isPlannerPlan = (a) => !!a?.active && a.plan === 'planner';

// ── Free-access links ─────────────────────────────────────────
export const accessLink = (code) => `${window.location.origin}${window.location.pathname}#/access/${code}`;

export async function readAccessInvite(rawCode) {
  const code = cleanCode(rawCode);
  if (!code) return null;
  const s = await getDoc(doc(db, 'accessInvites', code));
  return s.exists() ? { code, ...s.data() } : null;
}

// Why a link can't be used right now, or '' if it can.
export function inviteProblem(inv) {
  if (!inv) return 'That access link was not found. Check it, or ask whoever sent it for a new one.';
  if (!inv.active) return 'That access link has been switched off. Ask whoever sent it for a new one.';
  if ((inv.uses || 0) >= (inv.maxUses || 0)) return 'That access link has already been used. Ask whoever sent it for a new one.';
  if (inv.expiresAt && inv.expiresAt.toMillis() < Date.now()) return 'That access link has expired. Ask whoever sent it for a new one.';
  return '';
}

// Use a link: record access, count the use, and note who used it, in one go.
export async function redeemAccessInvite(rawCode) {
  const inv = await readAccessInvite(rawCode);
  const problem = inviteProblem(inv);
  if (problem) throw new Error(problem);
  const u = auth.currentUser;
  const b = writeBatch(db);
  b.set(doc(db, 'access', u.uid), { active: true, plan: inv.plan, source: 'invite', code: inv.code, label: inv.label || '', email: u.email || '', at: serverTimestamp() });
  b.update(doc(db, 'accessInvites', inv.code), { uses: increment(1) });
  b.set(doc(db, 'accessInvites', inv.code, 'redeemed', u.uid), { email: u.email || '', name: u.displayName || '', at: serverTimestamp() });
  await b.commit();
  return inv;
}

// ── Buying ────────────────────────────────────────────────────
// Opens Stripe's checkout page. Comes back to #/welcome when paid.
export async function startCheckout(plan) {
  try {
    const data = await pay('/checkout', { plan });
    if (data?.url) window.location.assign(data.url);
    return data;
  } catch (e) {
    throw new Error(e?.expose ? e.message : 'Checkout could not open just now. Please try again in a minute.');
  }
}

// ── Studio ────────────────────────────────────────────────────
export async function listAccessInvites() {
  const s = await getDocs(query(collection(db, 'accessInvites'), orderBy('createdAt', 'desc')));
  return s.docs.map((d) => ({ code: d.id, ...d.data() }));
}
export async function createAccessInvite({ plan, label, maxUses, days }) {
  const code = newCode();
  const expiresAt = Number(days) > 0 ? Timestamp.fromMillis(Date.now() + Number(days) * 86400000) : null;
  await setDoc(doc(db, 'accessInvites', code), {
    plan: plan === 'planner' ? 'planner' : 'couple', label: (label || '').trim(), maxUses: Math.max(1, Number(maxUses) || 1),
    uses: 0, active: true, expiresAt, createdAt: serverTimestamp(),
  });
  return code;
}
export const setInviteActive = (code, active) => updateDoc(doc(db, 'accessInvites', code), { active });
export async function listRedeemed(code) {
  const s = await getDocs(collection(db, 'accessInvites', code, 'redeemed'));
  return s.docs.map((d) => ({ uid: d.id, ...d.data() }));
}
// Newest first, a page at a time (cheap with thousands of customers).
export const ACCESS_PAGE = 50;
export async function listAccess(after = null) {
  const s = await getDocs(query(collection(db, 'access'), orderBy('at', 'desc'), ...(after ? [startAfter(after)] : []), limit(ACCESS_PAGE)));
  return { rows: s.docs.map((d) => ({ uid: d.id, ...d.data() })), next: s.docs.length === ACCESS_PAGE ? s.docs[s.docs.length - 1] : null };
}
export async function findAccessByEmail(email) {
  const e = email.trim();
  const s = await getDocs(query(collection(db, 'access'), where('email', 'in', [...new Set([e, e.toLowerCase()])]), limit(ACCESS_PAGE)));
  return s.docs.map((d) => ({ uid: d.id, ...d.data() }));
}
export const setAccessActive = (uid, active) => updateDoc(doc(db, 'access', uid), { active, changedAt: serverTimestamp() });
export const setAccessPlan = (uid, plan) => updateDoc(doc(db, 'access', uid), { plan, changedAt: serverTimestamp() });
// Existing users keep access: everyone already in a couple's planner, and
// every wedding-planner account. Skips anyone who has an access record.
// Safe to run more than once. Studio only (rules).
export async function grandfatherExisting() {
  const [planners, pros, have] = await Promise.all([
    getDocs(collection(db, 'planners')), getDocs(query(collection(db, 'users'))), getDocs(collection(db, 'access')),
  ]);
  const has = new Set(have.docs.map((d) => d.id));
  const people = new Map();
  planners.docs.forEach((d) => {
    const p = d.data();
    (p.members || []).forEach((uid, i) => { if (!people.has(uid)) people.set(uid, { plan: 'couple', email: (p.memberEmails || [])[i] || '' }); });
  });
  pros.docs.forEach((d) => { if (d.data().role === 'planner') people.set(d.id, { plan: 'planner', email: d.data().email || '' }); });
  const fresh = [...people].filter(([uid]) => !has.has(uid));
  for (let i = 0; i < fresh.length; i += 400) {
    const b = writeBatch(db);
    fresh.slice(i, i + 400).forEach(([uid, x]) => b.set(doc(db, 'access', uid), { active: true, plan: x.plan, source: 'existing', email: x.email, at: serverTimestamp() }));
    await b.commit();
  }
  return { checked: people.size, given: fresh.length, skipped: people.size - fresh.length };
}
// Couples a wedding planner set up before planner.setupBy existed: mark that
// planner as the one who set them up, so the couple can't remove them. A planner
// was set up by a wedding planner when its invite code is a draft invite; the
// planner who made it is the first on its list. Safe to run more than once.
// Studio only (rules).
export async function lockSetupPlanners() {
  const all = await getDocs(collection(db, 'planners'));
  const todo = [];
  for (const d of all.docs) {
    const p = d.data();
    const first = (p.proUids || [])[0];
    if (p.setupBy || !first || !p.joinCode) continue;
    const inv = await getDoc(doc(db, 'invites', p.joinCode)).catch(() => null);
    if (inv?.exists() && inv.data().draft === true && inv.data().plannerId === d.id) todo.push([d.id, first]);
  }
  for (let i = 0; i < todo.length; i += 400) {
    const b = writeBatch(db);
    todo.slice(i, i + 400).forEach(([pid, uid]) => b.update(doc(db, 'planners', pid), { setupBy: uid }));
    await b.commit();
  }
  return { checked: all.size, locked: todo.length };
}
export async function listPurchases(after = null) {
  const s = await getDocs(query(collection(db, 'purchases'), orderBy('at', 'desc'), ...(after ? [startAfter(after)] : []), limit(ACCESS_PAGE)));
  return { rows: s.docs.map((d) => ({ id: d.id, ...d.data() })), next: s.docs.length === ACCESS_PAGE ? s.docs[s.docs.length - 1] : null };
}
