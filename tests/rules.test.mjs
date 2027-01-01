// Security rules tests for couples, partners, the studio and wedding planners.
// Run with: npm run test:rules   (starts the Firestore emulator; needs Java)
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, arrayUnion, arrayRemove, deleteField, setLogLevel, writeBatch, increment, serverTimestamp, Timestamp } from 'firebase/firestore';
setLogLevel('silent');

const env = await initializeTestEnvironment({
  projectId: 'demo-redjam',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
});

const as = (uid, extra = {}) => env.authenticatedContext(uid, { email: `${uid}@x.com`, email_verified: true, ...extra }).firestore();
const studio = () => env.authenticatedContext('studio', { email: 'hello@redjamproduction.com', email_verified: true }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

const couple = (uid, extra = {}) => ({ ownerUid: uid, members: [uid], memberEmails: [`${uid}@x.com`], nameA: 'A', nameB: 'B', weddingDate: '', location: '', joinCode: 'CODE1', data: {}, ...extra });

let passed = 0;
async function test(name, fn) {
  await env.clearFirestore();
  try { await fn(); passed++; console.log(`  ok  ${name}`); } catch (e) { console.error(`  FAIL ${name}\n`, e); process.exitCode = 1; }
}
const seed = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
// Access records (paid, invited or existing users).
const grant = (uid, plan = 'couple', extra = {}) => seed((db) => setDoc(doc(db, `access/${uid}`), { active: true, plan, source: 'existing', ...extra }));
const seedBasics = () => seed(async (db) => {
  await setDoc(doc(db, 'access/alice'), { active: true, plan: 'couple', source: 'existing' });
  await setDoc(doc(db, 'access/pro'), { active: true, plan: 'planner', source: 'existing' });
  await setDoc(doc(db, 'access/pro2'), { active: true, plan: 'planner', source: 'existing' });
  await setDoc(doc(db, 'planners/p1'), couple('alice'));
  await setDoc(doc(db, 'invites/CODE1'), { plannerId: 'p1' });
  await setDoc(doc(db, 'users/pro'), { role: 'planner', name: 'Pat', business: 'Pat Events', email: 'pro@x.com' });
  await setDoc(doc(db, 'proInvites/PRO1'), { proUid: 'pro', name: 'Pat', business: 'Pat Events' });
  await setDoc(doc(db, 'users/pro2'), { role: 'planner', name: 'Q', business: '', email: 'pro2@x.com' });
  await setDoc(doc(db, 'proInvites/PRO2'), { proUid: 'pro2', name: 'Q', business: '' });
});
const link = (db, pid, code, proUid) => updateDoc(doc(db, 'planners', pid), { proUids: arrayUnion(proUid), [`pros.${proUid}`]: { name: 'x', business: '' }, lastProCode: code });

console.log('Existing couple behaviour');
await test('couple creates, reads, edits own planner', async () => {
  await grant('alice');
  const db = as('alice');
  await assertSucceeds(setDoc(doc(db, 'planners/p9'), couple('alice')));
  await assertSucceeds(getDoc(doc(db, 'planners/p9')));
  await assertSucceeds(updateDoc(doc(db, 'planners/p9'), { 'data.guests.list': [1] }));
  await assertSucceeds(getDocs(query(collection(db, 'planners'), where('members', 'array-contains', 'alice'))));
});
await test('stranger cannot read or edit a couple', async () => {
  await seedBasics();
  await assertFails(getDoc(doc(as('mallory'), 'planners/p1')));
  await assertFails(updateDoc(doc(as('mallory'), 'planners/p1'), { nameA: 'x' }));
  await assertFails(getDoc(doc(anon(), 'planners/p1')));
});
await test('partner joins with invite code, then edits', async () => {
  await seedBasics();
  const db = as('bob');
  await assertSucceeds(updateDoc(doc(db, 'planners/p1'), { members: arrayUnion('bob'), memberEmails: arrayUnion('bob@x.com'), lastJoinCode: 'CODE1' }));
  await assertSucceeds(updateDoc(doc(db, 'planners/p1'), { nameB: 'Bob' }));
});
await test('studio reads and lists everyone', async () => {
  await seedBasics();
  await assertSucceeds(getDoc(doc(studio(), 'planners/p1')));
  await assertSucceeds(getDocs(collection(studio(), 'planners')));
});
await test('couple cannot create a planner pre-linked to a planner', async () => {
  await grant('alice');
  await assertFails(setDoc(doc(as('alice'), 'planners/p9'), couple('alice', { proUids: ['pro'] })));
});

console.log('Wedding planners');
await test('planner profile: own only, role cannot change, couples cannot fake one', async () => {
  await grant('newpro', 'planner'); await grant('x', 'planner');
  await assertSucceeds(setDoc(doc(as('newpro'), 'users/newpro'), { role: 'planner', name: 'N', business: '', email: '' }));
  await assertFails(setDoc(doc(as('x'), 'users/y'), { role: 'planner', name: 'N' }));
  await assertFails(setDoc(doc(as('x'), 'users/x'), { role: 'admin' }));
  await assertFails(updateDoc(doc(as('newpro'), 'users/newpro'), { role: 'couple' }));
  await assertFails(getDoc(doc(as('x'), 'users/newpro')));
});
await test('unlinked planner sees nothing', async () => {
  await seedBasics();
  await assertFails(getDoc(doc(as('pro'), 'planners/p1')));
  await assertFails(getDocs(collection(as('pro'), 'planners')));
});
await test('couple accepts invite: planner can read, list, edit, see photos', async () => {
  await seedBasics();
  await seed((db) => setDoc(doc(db, 'planners/p1/images/i1'), { src: 'x', createdAt: 1 }));
  await assertSucceeds(link(as('alice'), 'p1', 'PRO1', 'pro'));
  const db = as('pro');
  await assertSucceeds(getDoc(doc(db, 'planners/p1')));
  const s = await assertSucceeds(getDocs(query(collection(db, 'planners'), where('proUids', 'array-contains', 'pro'))));
  assert.equal(s.size, 1);
  await assertSucceeds(updateDoc(doc(db, 'planners/p1'), { 'data.budget.total': 100 }));
  await assertSucceeds(getDoc(doc(db, 'planners/p1/images/i1')));
});
await test('linked planner cannot touch access or ownership', async () => {
  await seedBasics();
  await link(as('alice'), 'p1', 'PRO1', 'pro');
  const db = as('pro');
  await assertFails(updateDoc(doc(db, 'planners/p1'), { members: arrayUnion('pro') }));
  await assertFails(updateDoc(doc(db, 'planners/p1'), { ownerUid: 'pro' }));
  await assertFails(updateDoc(doc(db, 'planners/p1'), { proUids: arrayUnion('pal') }));
  await assertFails(deleteDoc(doc(db, 'planners/p1')));
});
await test('couple cannot add a planner without that planner\'s invite', async () => {
  await seedBasics();
  await assertFails(updateDoc(doc(as('alice'), 'planners/p1'), { proUids: arrayUnion('pro') }));
  await assertFails(link(as('alice'), 'p1', 'PRO2', 'pro'));
});
await test('stranger cannot link themselves to a couple', async () => {
  await seedBasics();
  await assertFails(link(as('pro'), 'p1', 'PRO1', 'pro'));
});
await test('couple removes a planner: access stops', async () => {
  await seedBasics();
  await link(as('alice'), 'p1', 'PRO1', 'pro');
  await assertSucceeds(updateDoc(doc(as('alice'), 'planners/p1'), { proUids: arrayRemove('pro'), 'pros.pro': deleteField() }));
  await assertFails(getDoc(doc(as('pro'), 'planners/p1')));
});
await test('planner can remove themselves but not another planner', async () => {
  await seedBasics();
  await link(as('alice'), 'p1', 'PRO1', 'pro');
  await link(as('alice'), 'p1', 'PRO2', 'pro2');
  await assertFails(updateDoc(doc(as('pro'), 'planners/p1'), { proUids: arrayRemove('pro2') }));
  await assertSucceeds(updateDoc(doc(as('pro'), 'planners/p1'), { proUids: arrayRemove('pro'), 'pros.pro': deleteField() }));
});
await test('at most 3 planners per couple', async () => {
  await seedBasics();
  await seed(async (db) => { for (const u of ['p3', 'p4']) await setDoc(doc(db, `proInvites/${u}`), { proUid: u }); });
  await link(as('alice'), 'p1', 'PRO1', 'pro');
  await link(as('alice'), 'p1', 'PRO2', 'pro2');
  await assertSucceeds(link(as('alice'), 'p1', 'p3', 'p3'));
  await assertFails(link(as('alice'), 'p1', 'p4', 'p4'));
});
await test('only planner accounts create planner invite links, for themselves', async () => {
  await seedBasics();
  await assertSucceeds(setDoc(doc(as('pro'), 'proInvites/NEW1'), { proUid: 'pro', name: 'Pat', business: '' }));
  await assertFails(setDoc(doc(as('alice'), 'proInvites/NEW2'), { proUid: 'alice', name: 'A', business: '' }));
  await assertFails(setDoc(doc(as('pro'), 'proInvites/NEW3'), { proUid: 'pro2', name: 'Q', business: '' }));
});

console.log('Planner sets up a couple');
const draft = (uid) => ({ ownerUid: '', members: [], memberEmails: [], draft: true, proUids: [uid], setupBy: uid, pros: { [uid]: { name: 'Pat' } }, nameA: 'C', nameB: 'D', joinCode: 'DRAFT1', data: {} });
await test('planner creates a draft and its invite; couple accounts cannot', async () => {
  await seedBasics();
  await assertSucceeds(setDoc(doc(as('pro'), 'planners/d1'), draft('pro')));
  await assertSucceeds(setDoc(doc(as('pro'), 'invites/DRAFT1'), { plannerId: 'd1', draft: true }));
  await assertSucceeds(updateDoc(doc(as('pro'), 'planners/d1'), { 'data.budget.total': 5 }));
  await assertFails(setDoc(doc(as('alice'), 'planners/d2'), draft('alice')));
});
await test('couple claims draft, partner joins, planner keeps access but no ownership', async () => {
  await seedBasics();
  await seed(async (db) => { await setDoc(doc(db, 'planners/d1'), draft('pro')); await setDoc(doc(db, 'invites/DRAFT1'), { plannerId: 'd1', draft: true }); });
  await assertFails(updateDoc(doc(as('carol'), 'planners/d1'), { members: ['carol'], memberEmails: ['c'], ownerUid: 'carol', draft: false, lastJoinCode: 'CODE1' }));
  await assertSucceeds(updateDoc(doc(as('carol'), 'planners/d1'), { members: ['carol'], memberEmails: ['c'], ownerUid: 'carol', draft: false, lastJoinCode: 'DRAFT1' }));
  // Second claim attempt fails; the partner joins normally.
  await assertFails(updateDoc(doc(as('dave'), 'planners/d1'), { members: ['dave'], memberEmails: ['d'], ownerUid: 'dave', draft: false, lastJoinCode: 'DRAFT1' }));
  await assertSucceeds(updateDoc(doc(as('dave'), 'planners/d1'), { members: arrayUnion('dave'), memberEmails: arrayUnion('d'), lastJoinCode: 'DRAFT1' }));
  await assertSucceeds(getDoc(doc(as('pro'), 'planners/d1')));
  await assertFails(deleteDoc(doc(as('pro'), 'planners/d1')));
  // The couple cannot remove the planner who set them up; that planner can leave.
  await assertFails(updateDoc(doc(as('carol'), 'planners/d1'), { proUids: arrayRemove('pro') }));
  await assertSucceeds(updateDoc(doc(as('pro'), 'planners/d1'), { proUids: arrayRemove('pro'), 'pros.pro': deleteField() }));
  await assertFails(getDoc(doc(as('pro'), 'planners/d1')));
});
await test('a draft must name its planner as setupBy', async () => {
  await seedBasics();
  const { setupBy, ...noSetup } = draft('pro');
  await assertFails(setDoc(doc(as('pro'), 'planners/d1'), noSetup));
  await assertFails(setDoc(doc(as('pro'), 'planners/d1'), { ...draft('pro'), setupBy: 'pro2' }));
  await assertFails(setDoc(doc(as('alice'), 'planners/p8'), couple('alice', { setupBy: 'pro' })));
});
await test('set-up planner is locked in: couple cannot remove or unlock; other planners still removable', async () => {
  await seedBasics();
  await seed(async (db) => {
    await setDoc(doc(db, 'planners/d1'), { ...draft('pro'), ownerUid: 'carol', members: ['carol'], memberEmails: ['c'], draft: false, proUids: ['pro', 'pro2'], pros: { pro: { name: 'Pat' }, pro2: { name: 'Q' } } });
  });
  const carol = as('carol');
  await assertFails(updateDoc(doc(carol, 'planners/d1'), { proUids: arrayRemove('pro'), 'pros.pro': deleteField() }));
  await assertFails(updateDoc(doc(carol, 'planners/d1'), { setupBy: '' }));
  await assertFails(updateDoc(doc(carol, 'planners/d1'), { setupBy: deleteField() }));
  await assertFails(updateDoc(doc(carol, 'planners/d1'), { setupBy: 'pro2', proUids: arrayRemove('pro') }));
  await assertFails(updateDoc(doc(as('pro2'), 'planners/d1'), { setupBy: 'pro2' }));
  await assertSucceeds(updateDoc(doc(carol, 'planners/d1'), { 'data.budget.total': 9 }));
  await assertSucceeds(updateDoc(doc(carol, 'planners/d1'), { proUids: arrayRemove('pro2'), 'pros.pro2': deleteField() }));
  // The studio can still remove them if something goes wrong.
  await assertSucceeds(updateDoc(doc(studio(), 'planners/d1'), { proUids: arrayRemove('pro'), 'pros.pro': deleteField() }));
});
await test('studio can mark older set-up planners (backfill)', async () => {
  await seedBasics();
  await seed((db) => setDoc(doc(db, 'planners/p1'), couple('alice', { proUids: ['pro'], pros: { pro: { name: 'Pat' } } })));
  await assertFails(updateDoc(doc(as('alice'), 'planners/p1'), { setupBy: 'pro' }));
  await assertFails(updateDoc(doc(as('pro'), 'planners/p1'), { setupBy: 'pro' }));
  await assertSucceeds(updateDoc(doc(studio(), 'planners/p1'), { setupBy: 'pro' }));
  await assertFails(updateDoc(doc(as('alice'), 'planners/p1'), { proUids: arrayRemove('pro') }));
});
await test('couple starts free from a planner invite link; that planner is locked in', async () => {
  await seedBasics();
  const free = (uid, extra = {}) => couple(uid, { proUids: ['pro'], setupBy: 'pro', lastProCode: 'PRO1', pros: { pro: { name: 'Pat' } }, ...extra });
  // No access of their own, and still allowed.
  await assertSucceeds(setDoc(doc(as('nina'), 'planners/f1'), free('nina')));
  await assertFails(updateDoc(doc(as('nina'), 'planners/f1'), { proUids: arrayRemove('pro'), 'pros.pro': deleteField() }));
  await assertSucceeds(updateDoc(doc(as('nina'), 'planners/f1'), { 'data.budget.total': 3 }));
  await assertSucceeds(getDoc(doc(as('pro'), 'planners/f1')));
  // Must link exactly the inviting planner, locked in.
  await assertFails(setDoc(doc(as('nina'), 'planners/f2'), free('nina', { setupBy: '' })));
  await assertFails(setDoc(doc(as('nina'), 'planners/f2'), free('nina', { proUids: ['pro2'], setupBy: 'pro2' })));
  await assertFails(setDoc(doc(as('nina'), 'planners/f2'), free('nina', { proUids: ['pro', 'pro2'] })));
  await assertFails(setDoc(doc(as('nina'), 'planners/f2'), free('nina', { lastProCode: 'NOPE' })));
  await assertFails(setDoc(doc(as('nina'), 'planners/f2'), free('nina', { members: ['nina', 'x'] })));
  // Not when the planner's own plan has ended.
  await seed((db) => setDoc(doc(db, 'access/pro'), { active: false, plan: 'planner', source: 'existing' }));
  await assertFails(setDoc(doc(as('nina'), 'planners/f3'), free('nina')));
});
await test('partner-style join cannot sneak into an unclaimed draft', async () => {
  await seed(async (db) => { await setDoc(doc(db, 'planners/d1'), draft('pro')); await setDoc(doc(db, 'invites/DRAFT1'), { plannerId: 'd1' }); });
  await assertFails(updateDoc(doc(as('eve'), 'planners/d1'), { members: arrayUnion('eve'), memberEmails: arrayUnion('e'), lastJoinCode: 'DRAFT1' }));
});
await test('planner can delete an unclaimed draft', async () => {
  await seed((db) => setDoc(doc(db, 'planners/d1'), draft('pro')));
  await assertSucceeds(deleteDoc(doc(as('pro'), 'planners/d1')));
});

console.log('Access: paid, invited and existing users');
const ownPlanner = (db, id = 'p9', uid = 'zoe') => setDoc(doc(db, `planners/${id}`), couple(uid));
const accessLink = (extra = {}) => seed((db) => setDoc(doc(db, 'accessInvites/FREE1'), { plan: 'couple', label: 'Clients', maxUses: 2, uses: 0, active: true, expiresAt: null, ...extra }));
const redeem = (uid, code = 'FREE1', plan = 'couple', over = {}) => {
  const db = as(uid);
  const b = writeBatch(db);
  b.set(doc(db, `access/${uid}`), { active: true, plan, source: 'invite', code, label: 'Clients', email: `${uid}@x.com`, ...over });
  b.update(doc(db, `accessInvites/${code}`), { uses: increment(1) });
  b.set(doc(db, `accessInvites/${code}/redeemed/${uid}`), { email: `${uid}@x.com` });
  return b.commit();
};
await test('no access: cannot start a planner, a planner account, or a draft', async () => {
  await assertFails(ownPlanner(as('zoe')));
  await assertFails(setDoc(doc(as('zoe'), 'users/zoe'), { role: 'planner', name: 'Z', business: '', email: '' }));
  await grant('zoe', 'couple');
  await assertFails(setDoc(doc(as('zoe'), 'users/zoe'), { role: 'planner', name: 'Z', business: '', email: '' }));
  await assertSucceeds(ownPlanner(as('zoe')));
});
await test('access switched off: cannot start a new planner, but existing planner still opens and saves', async () => {
  await seedBasics();
  await grant('alice', 'couple', { active: false });
  await assertFails(ownPlanner(as('alice'), 'p9', 'alice'));
  await assertSucceeds(getDoc(doc(as('alice'), 'planners/p1')));
  await assertSucceeds(updateDoc(doc(as('alice'), 'planners/p1'), { 'data.budget.total': 1 }));
});
await test('no access needed: partner joins, couple claims a draft, couple accepts a planner invite', async () => {
  await seedBasics();
  await seed(async (db) => { await setDoc(doc(db, 'planners/d1'), draft('pro')); await setDoc(doc(db, 'invites/DRAFT1'), { plannerId: 'd1', draft: true }); });
  await assertSucceeds(updateDoc(doc(as('bob'), 'planners/p1'), { members: arrayUnion('bob'), memberEmails: arrayUnion('bob@x.com'), lastJoinCode: 'CODE1' }));
  await assertSucceeds(updateDoc(doc(as('carol'), 'planners/d1'), { members: ['carol'], memberEmails: ['c'], ownerUid: 'carol', draft: false, lastJoinCode: 'DRAFT1' }));
  await seed((db) => setDoc(doc(db, 'planners/p5'), couple('nopay')));
  await assertSucceeds(link(as('nopay'), 'p5', 'PRO1', 'pro'));
});
await test('people cannot give themselves access', async () => {
  await assertFails(setDoc(doc(as('zoe'), 'access/zoe'), { active: true, plan: 'couple' }));
  await assertFails(setDoc(doc(as('zoe'), 'access/zoe'), { active: true, plan: 'couple', source: 'invite', code: 'NOPE' }));
  await grant('zoe', 'couple', { active: false });
  await assertFails(updateDoc(doc(as('zoe'), 'access/zoe'), { active: true }));
  await assertFails(getDoc(doc(as('zoe'), 'access/alice')));
  await assertFails(getDocs(collection(as('zoe'), 'access')));
});
await test('free-access link: works, counts uses, stops when used up', async () => {
  await accessLink();
  await assertSucceeds(redeem('u1'));
  await assertSucceeds(ownPlanner(as('u1'), 'p9', 'u1'));
  await assertSucceeds(redeem('u2'));
  await assertFails(redeem('u3'));
  const inv = await getDoc(doc(studio(), 'accessInvites/FREE1'));
  assert.equal(inv.data().uses, 2);
  await assertSucceeds(getDocs(collection(studio(), 'accessInvites/FREE1/redeemed')));
});
await test('free-access link: not when switched off or expired, and plan must match', async () => {
  await accessLink({ active: false });
  await assertFails(redeem('u1'));
  await accessLink({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
  await assertFails(redeem('u1'));
  await accessLink();
  await assertFails(redeem('u1', 'FREE1', 'planner'));
  await assertFails(redeem('u1', 'FREE1', 'couple', { active: true, source: 'purchase' }));
});
await test('free-access link: cannot skip the count or reuse it', async () => {
  await accessLink();
  const db = as('u1');
  await assertFails(setDoc(doc(db, 'access/u1'), { active: true, plan: 'couple', source: 'invite', code: 'FREE1' }));
  await assertSucceeds(redeem('u1'));
  await assertFails(redeem('u1'));
  await assertFails(updateDoc(doc(db, 'accessInvites/FREE1'), { uses: 0 }));
  await assertFails(updateDoc(doc(db, 'accessInvites/FREE1'), { maxUses: 99 }));
  await assertFails(getDocs(collection(db, 'accessInvites')));
});
await test('planner link gives a planner account; couple can move up to a planner plan', async () => {
  await accessLink({ plan: 'planner', maxUses: 5 });
  await grant('cp', 'couple');
  await assertSucceeds(redeem('cp', 'FREE1', 'planner'));
  await assertSucceeds(setDoc(doc(as('cp'), 'users/cp'), { role: 'planner', name: 'C', business: '', email: '' }));
  await assertSucceeds(setDoc(doc(as('cp'), 'planners/d9'), draft('cp')));
  await assertSucceeds(setDoc(doc(as('cp'), 'proInvites/CPX'), { proUid: 'cp', name: 'C', business: '' }));
});
await test('planner whose plan ended cannot set up new couples or invite links', async () => {
  await seedBasics();
  await grant('pro', 'planner', { active: false });
  await assertFails(setDoc(doc(as('pro'), 'planners/d1'), draft('pro')));
  await assertFails(setDoc(doc(as('pro'), 'proInvites/NEW1'), { proUid: 'pro', name: 'Pat', business: '' }));
});
await test('studio manages links and access; purchases are written only by the payment service', async () => {
  const db = studio();
  await assertSucceeds(setDoc(doc(db, 'accessInvites/S1'), { plan: 'couple', label: 'T', maxUses: 1, uses: 0, active: true, expiresAt: null }));
  await assertSucceeds(getDocs(collection(db, 'accessInvites')));
  await assertSucceeds(setDoc(doc(db, 'access/zoe'), { active: true, plan: 'couple', source: 'studio' }));
  await assertSucceeds(updateDoc(doc(db, 'access/zoe'), { active: false }));
  await assertSucceeds(getDocs(collection(db, 'access')));
  await assertSucceeds(getDocs(collection(db, 'purchases')));
  await assertFails(setDoc(doc(db, 'purchases/x'), { a: 1 }));
  await assertFails(setDoc(doc(as('zoe'), 'purchases/y'), { a: 1 }));
  await assertFails(getDocs(collection(as('zoe'), 'purchases')));
  await assertSucceeds(ownPlanner(db, 'p8', 'studio'));
});
const BOT = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').match(/request\.auth\.uid == '([^']+)'/)[1];
await test('payment service account: writes access and purchases, nothing else', async () => {
  await seedBasics();
  const db = as(BOT);
  await assertSucceeds(setDoc(doc(db, 'access/zoe'), { active: true, plan: 'couple', source: 'purchase' }));
  await assertSucceeds(updateDoc(doc(db, 'access/zoe'), { active: false }));
  await assertSucceeds(getDocs(query(collection(db, 'access'), where('paymentIntent', '==', 'pi_1'))));
  await assertSucceeds(setDoc(doc(db, 'purchases/cs_1'), { uid: 'zoe' }));
  await assertFails(getDoc(doc(db, 'planners/p1')));
  await assertFails(updateDoc(doc(db, 'planners/p1'), { nameA: 'x' }));
  await assertFails(setDoc(doc(db, 'accessInvites/X'), { plan: 'couple', uses: 0, maxUses: 9, active: true }));
  await assertFails(setDoc(doc(db, 'planners/p9'), couple(BOT)));
});
await test('anyone can read a link by its code (to show what it gives)', async () => {
  await accessLink();
  await assertSucceeds(getDoc(doc(anon(), 'accessInvites/FREE1')));
});

console.log('Trials for leads');
const DAY = 86400000;
const ago = (days) => Timestamp.fromMillis(Date.now() - days * DAY);
const trialLink = (extra = {}) => accessLink({ maxUses: 5, trialDays: 3, ...extra });
const startTrial = (uid, over = {}) => redeem(uid, 'FREE1', 'couple', { trialDays: 3, at: serverTimestamp(), ...over });
// A lead (and their partner) whose trial started `days` ago.
const seedTrial = (days) => seed(async (db) => {
  await setDoc(doc(db, 'access/lead'), { active: true, plan: 'couple', source: 'invite', code: 'OLD', trialDays: 3, at: ago(days) });
  await setDoc(doc(db, 'planners/t1'), couple('lead', { members: ['lead', 'mate'], trialEndsAt: ago(days - 3), data: { notes: 'ours' } }));
  await setDoc(doc(db, 'invites/CODE1'), { plannerId: 't1' });
});
await test('trial link: starts on the server clock, and the planner must carry its end', async () => {
  await trialLink();
  await assertFails(redeem('lead')); // leaving the trial out
  await assertFails(startTrial('lead', { trialDays: 30 }));
  await assertFails(startTrial('lead', { at: Timestamp.fromMillis(Date.now() + 30 * DAY) }));
  await assertSucceeds(startTrial('lead'));
  const db = as('lead');
  const at = (await getDoc(doc(db, 'access/lead'))).data().at;
  const end = new Timestamp(at.seconds + 3 * 86400, at.nanoseconds);
  await assertFails(setDoc(doc(db, 'planners/t1'), couple('lead')));
  await assertFails(setDoc(doc(db, 'planners/t1'), couple('lead', { trialEndsAt: new Timestamp(end.seconds + 60, 0) })));
  await assertSucceeds(setDoc(doc(db, 'planners/t1'), couple('lead', { trialEndsAt: end })));
});
await test('during a trial: both partners edit, nobody can extend it or start another', async () => {
  await seedTrial(1);
  await trialLink();
  await assertSucceeds(updateDoc(doc(as('lead'), 'planners/t1'), { 'data.x': 1 }));
  await assertSucceeds(updateDoc(doc(as('mate'), 'planners/t1'), { 'data.x': 2 }));
  for (const v of [null, deleteField(), ago(-90)]) await assertFails(updateDoc(doc(as('lead'), 'planners/t1'), { trialEndsAt: v }));
  await assertFails(updateDoc(doc(as('lead'), 'access/lead'), { trialDays: 90 }));
  await assertFails(startTrial('lead'));
});
await test('after a trial: locked for everyone but the studio, nothing lost', async () => {
  await seedTrial(4);
  await trialLink();
  await seed((db) => updateDoc(doc(db, 'planners/t1'), { proUids: ['pro'] }));
  for (const who of ['lead', 'mate', 'pro']) await assertFails(updateDoc(doc(as(who), 'planners/t1'), { 'data.x': 1 }));
  await assertFails(updateDoc(doc(as('lead'), 'planners/t1'), { trialEndsAt: null }));
  await assertFails(updateDoc(doc(as('new'), 'planners/t1'), { members: arrayUnion('new'), memberEmails: arrayUnion('new@x.com'), lastJoinCode: 'CODE1' }));
  await assertFails(setDoc(doc(as('lead'), 'planners/t2'), couple('lead', { trialEndsAt: ago(1) })));
  await assertFails(startTrial('lead'));
  const p = await assertSucceeds(getDoc(doc(as('lead'), 'planners/t1')));
  assert.equal(p.data().data.notes, 'ours');
  await assertSucceeds(updateDoc(doc(studio(), 'planners/t1'), { 'data.x': 1 }));
});
await test('booked: the studio unlocks the same login and planner for good', async () => {
  await seedTrial(4);
  const db = studio();
  await assertSucceeds(updateDoc(doc(db, 'access/lead'), { active: true, trialDays: deleteField() }));
  const own = await assertSucceeds(getDocs(query(collection(db, 'planners'), where('ownerUid', '==', 'lead'))));
  await assertSucceeds(updateDoc(own.docs[0].ref, { trialEndsAt: null }));
  await assertSucceeds(updateDoc(doc(as('lead'), 'planners/t1'), { 'data.x': 1 }));
  await assertSucceeds(updateDoc(doc(as('mate'), 'planners/t1'), { 'data.x': 2 }));
  await assertSucceeds(setDoc(doc(as('lead'), 'planners/t2'), couple('lead')));
});
await test('booked: a normal free-access link lifts the trial too', async () => {
  await seedTrial(4);
  await accessLink();
  await assertSucceeds(redeem('lead'));
  await assertFails(updateDoc(doc(as('mate'), 'planners/t1'), { trialEndsAt: null }));
  await assertSucceeds(updateDoc(doc(as('lead'), 'planners/t1'), { trialEndsAt: null }));
  await assertSucceeds(updateDoc(doc(as('mate'), 'planners/t1'), { 'data.x': 2 }));
});

await env.cleanup();
console.log(`${passed} rules tests passed`);
