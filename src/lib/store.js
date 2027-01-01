import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  doc, onSnapshot, updateDoc, setDoc, getDoc, getDocFromCache, deleteDoc, serverTimestamp, collection, query, where, getDocs,
  arrayUnion, arrayRemove, addDoc, orderBy, deleteField, limit, startAfter,
} from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { PAYMENTS_URL } from '../firebase-config.js';
import { trialEnd } from './access.js';

// ── Free-plan budget ─────────────────────────────────────────────
// One document per couple. Edits are batched: we wait until typing pauses
// (SAVE_DELAY) and then write only the blocks that changed, in ONE write.
// A couple editing for an hour typically costs ~30–80 writes.
const SAVE_DELAY = 4000;
const MAX_WAIT = 20000;

const setPath = (obj, path, value) => {
  const [s, k] = path;
  return { ...obj, [s]: { ...(obj?.[s] || {}), [k]: value } };
};

export function usePlanner(pid) {
  const [planner, setPlanner] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState('saved'); // saved | pending | saving | offline | error
  const dirty = useRef(new Map()); // "section.key" -> value
  const timer = useRef(null);
  const firstDirtyAt = useRef(0);
  const ref = useMemo(() => (pid ? doc(db, 'planners', pid) : null), [pid]);

  useEffect(() => {
    if (!ref) return undefined;
    setPlanner(null);
    return onSnapshot(ref, { includeMetadataChanges: false }, (snap) => {
      if (!snap.exists()) { setError('not-found'); return; }
      const remote = snap.data();
      notePhotos(snap.id, remote);
      // Keep any local edits that have not been sent yet.
      let data = remote.data || {};
      for (const [p, v] of dirty.current) data = setPath(data, p.split('.'), v);
      setPlanner({ id: snap.id, ...remote, data });
    }, (e) => setError(e.code || 'error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current); timer.current = null;
    if (!ref || dirty.current.size === 0) return;
    const patch = { updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.email || '' };
    for (const [p, v] of dirty.current) patch[`data.${p}`] = v;
    const sent = new Map(dirty.current);
    dirty.current.clear();
    firstDirtyAt.current = 0;
    setStatus('saving');
    try {
      // Resolves once the server confirms; with offline cache it queues and syncs later.
      await updateDoc(ref, patch);
      if (dirty.current.size === 0) setStatus('saved');
    } catch (e) {
      console.error(e);
      for (const [p, v] of sent) if (!dirty.current.has(p)) dirty.current.set(p, v);
      setStatus('error');
    }
  }, [ref]);

  const update = useCallback((section, key, value) => {
    dirty.current.set(`${section}.${key}`, value);
    setPlanner((pl) => (pl ? { ...pl, data: setPath(pl.data, [section, key], value) } : pl));
    setStatus(navigator.onLine ? 'pending' : 'offline');
    const now = Date.now();
    if (!firstDirtyAt.current) firstDirtyAt.current = now;
    clearTimeout(timer.current);
    const wait = Math.max(0, Math.min(SAVE_DELAY, MAX_WAIT - (now - firstDirtyAt.current)));
    timer.current = setTimeout(flush, wait);
  }, [flush]);

  const updateMeta = useCallback(async (patch) => {
    setPlanner((pl) => ({ ...pl, ...patch }));
    await updateDoc(ref, { ...patch, updatedAt: serverTimestamp() });
  }, [ref]);

  // Save straight away when the tab is hidden or closed.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  useEffect(() => {
    const warn = (e) => { if (dirty.current.size) { flush(); e.preventDefault(); } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [flush]);

  return { planner, error, status, update, updateMeta, flush };
}

// ── Planners list / creation / joining ──────────────────────────
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => CODE_CHARS[n % CODE_CHARS.length]).join('');

export async function listMyPlanners(uid) {
  const snap = await getDocs(query(collection(db, 'planners'), where('members', 'array-contains', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Studio: couples a page at a time so opening the Studio stays cheap with
// thousands of couples. Upcoming weddings soonest first (couples without a
// date come first, on the first page); past weddings newest first.
export const STUDIO_PAGE = 25;
const today = () => new Date().toISOString().slice(0, 10);
const asRows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
export async function listPlannersPage({ past = false, after = null } = {}) {
  const base = collection(db, 'planners');
  const q = past
    ? query(base, where('weddingDate', '<', today()), where('weddingDate', '>', ''), orderBy('weddingDate', 'desc'), ...(after ? [startAfter(after)] : []), limit(STUDIO_PAGE))
    : query(base, where('weddingDate', '>=', today()), orderBy('weddingDate'), ...(after ? [startAfter(after)] : []), limit(STUDIO_PAGE));
  const snap = await getDocs(q);
  let rows = asRows(snap);
  if (!past && !after) rows = asRows(await getDocs(query(base, where('weddingDate', '==', ''), limit(STUDIO_PAGE)))).concat(rows);
  return { rows, next: snap.docs.length === STUDIO_PAGE ? snap.docs[snap.docs.length - 1] : null };
}
// Studio search by a couple's sign-in email (exact match, any wedding date).
export async function findPlannersByEmail(email) {
  return asRows(await getDocs(query(collection(db, 'planners'), where('memberEmails', 'array-contains-any', [...new Set([email.trim(), email.trim().toLowerCase()])]), limit(STUDIO_PAGE))));
}

// freeFrom: a wedding planner's invite (#/pro/CODE). Couples who come in
// through it start free; that planner is linked from the start and stays on
// (setupBy), because the planner pays for it.
export async function createPlanner({ nameA, nameB, weddingDate, location }, freeFrom = null) {
  const u = auth.currentUser;
  const ref = doc(collection(db, 'planners'));
  const code = newCode();
  // On a trial, the planner carries the trial's end time (the rules check it).
  const trialEndsAt = freeFrom ? null : trialEnd((await getDoc(doc(db, 'access', u.uid))).data());
  await setDoc(ref, {
    ...(trialEndsAt ? { trialEndsAt } : {}),
    ownerUid: u.uid, members: [u.uid], memberEmails: [u.email || ''],
    ...(freeFrom ? {
      proUids: [freeFrom.proUid], setupBy: freeFrom.proUid, lastProCode: freeFrom.code,
      pros: { [freeFrom.proUid]: { name: freeFrom.name || '', business: freeFrom.business || '' } },
    } : {}),
    nameA, nameB, weddingDate: weddingDate || '', location: location || '',
    dateSetAt: weddingDate ? new Date().toISOString().slice(0, 10) : '',
    joinCode: code, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), data: {}, photos: {}, photosMoved: true,
  });
  await setDoc(doc(db, 'invites', code), { plannerId: ref.id });
  return ref.id;
}

const cleanCode = (raw) => String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function joinPlanner(rawCode) {
  const code = cleanCode(rawCode);
  const inv = await getDoc(doc(db, 'invites', code));
  if (!inv.exists()) throw new Error('That code was not found. Check it and try again.');
  const pid = inv.data().plannerId;
  const u = auth.currentUser;
  const ref = doc(db, 'planners', pid);
  try {
    if (inv.data().draft) {
      // Set up by a wedding planner: the first of the couple in claims it and
      // becomes its owner. If it was already claimed, join as the partner below.
      try {
        await updateDoc(ref, { members: [u.uid], memberEmails: [u.email || ''], ownerUid: u.uid, draft: false, lastJoinCode: code });
        return pid;
      } catch { /* already claimed */ }
    }
    await updateDoc(ref, { members: arrayUnion(u.uid), memberEmails: arrayUnion(u.email || ''), lastJoinCode: code });
  } catch (e) {
    // Already a member is fine.
    const mine = await getDoc(doc(db, 'planners', pid)).catch(() => null);
    if (!mine?.exists()) throw new Error('Could not join this planner. It may already have the maximum number of people.');
  }
  return pid;
}

// ── Wedding planners ("pros") ─────────────────────────────────
// A planner account has a users/{uid} profile with role 'planner'. Couples
// have no profile. A couple links a planner by adding them to proUids.
export const MAX_PROS = 3;

export async function loadProfile(uid) {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? snap.data() : null;
  } catch { return null; }
}

export async function createPlannerProfile({ name, business }) {
  const u = auth.currentUser;
  const profile = { role: 'planner', name: (name || u.displayName || '').trim(), business: (business || '').trim(), email: u.email || '', createdAt: serverTimestamp() };
  await setDoc(doc(db, 'users', u.uid), profile);
  return profile;
}

// The planner's own reusable invite link for couples.
export async function ensureProInvite(profile) {
  if (profile.inviteCode) return profile.inviteCode;
  const u = auth.currentUser;
  const code = newCode();
  await setDoc(doc(db, 'proInvites', code), { proUid: u.uid, name: profile.name || '', business: profile.business || '', createdAt: serverTimestamp() });
  await updateDoc(doc(db, 'users', u.uid), { inviteCode: code });
  return code;
}

export async function readProInvite(rawCode) {
  const snap = await getDoc(doc(db, 'proInvites', cleanCode(rawCode)));
  return snap.exists() ? { code: snap.id, ...snap.data() } : null;
}

export async function listMyCouples(uid) {
  const snap = await getDocs(query(collection(db, 'planners'), where('proUids', 'array-contains', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.weddingDate || '9999').localeCompare(b.weddingDate || '9999'));
}

// A couple shares their planner with a wedding planner who invited them.
export async function linkPro(pid, invite) {
  await updateDoc(doc(db, 'planners', pid), {
    proUids: arrayUnion(invite.proUid),
    [`pros.${invite.proUid}`]: { name: invite.name || '', business: invite.business || '' },
    lastProCode: invite.code,
  });
}

// A couple removes a planner they invited, or a planner removes themselves.
// (The planner who set the couple up, planner.setupBy, can't be removed by the couple.)
export async function unlinkPro(pid, proUid) {
  await updateDoc(doc(db, 'planners', pid), { proUids: arrayRemove(proUid), [`pros.${proUid}`]: deleteField() });
}

// A wedding planner sets up a planner for a couple, who claim it with the invite link.
export async function createDraftPlanner({ nameA, nameB, weddingDate, location }, profile) {
  const u = auth.currentUser;
  const ref = doc(collection(db, 'planners'));
  const code = newCode();
  await setDoc(ref, {
    ownerUid: '', members: [], memberEmails: [], draft: true,
    proUids: [u.uid], setupBy: u.uid, pros: { [u.uid]: { name: profile?.name || '', business: profile?.business || '' } },
    nameA, nameB, weddingDate: weddingDate || '', location: location || '',
    dateSetAt: weddingDate ? new Date().toISOString().slice(0, 10) : '',
    joinCode: code, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), data: {}, photos: {}, photosMoved: true,
  });
  await setDoc(doc(db, 'invites', code), { plannerId: ref.id, draft: true });
  return ref.id;
}

export const inviteLink = (code, kind = 'join') => `${window.location.origin}${window.location.pathname}#/${kind}/${code}`;

export async function deletePlanner(pid, code) {
  if (code) await deleteDoc(doc(db, 'invites', code)).catch(() => {});
  await deleteDoc(doc(db, 'planners', pid));
}

// ── Inspiration images ─────────────────────────────────────────
// Photos are shrunk in the browser (max 1000px, ~60–100 KB), stored as files
// in Cloudflare R2 by the payment service (free up to 10 GB), and listed in
// the planner document itself (planner.photos), which the app already
// listens to, so opening a mood board costs no extra database reads.
// Older planners kept photos inside the database (planners/{pid}/images);
// they are moved over automatically the first time a mood board opens.
export const MAX_IMAGES = 60;
const imageCache = new Map(); // pid -> Promise<array>
const photoMaps = new Map(); // pid -> latest planner.photos from the live planner
export const imagesBus = new EventTarget();
const changed = (pid, list) => { imagesBus.dispatchEvent(new CustomEvent('change', { detail: { pid, list } })); return list; };
const byDate = (m) => Object.entries(m || {}).map(([id, v]) => ({ id, ...v })).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

// Called by usePlanner whenever the planner changes (e.g. a partner adds a photo).
function notePhotos(pid, remote) {
  const m = remote.photos || {};
  const prev = photoMaps.get(pid);
  photoMaps.set(pid, m);
  if (prev && prev !== m && remote.photosMoved && JSON.stringify(prev) !== JSON.stringify(m)) {
    const list = byDate(m);
    imageCache.set(pid, Promise.resolve(list));
    changed(pid, list);
  }
}

async function photoService(method, path, body, headers = {}) {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch(`${PAYMENTS_URL}${path}`, { method, body, headers: { authorization: `Bearer ${token}`, ...headers } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Could not save that photo. Please try again.');
  return data;
}
const dataUrlToBlob = async (src) => (await fetch(src)).blob();
async function uploadPhoto(pid, src) {
  const blob = await dataUrlToBlob(src);
  return photoService('POST', '/img', blob, { 'content-type': blob.type || 'image/jpeg', 'x-planner-id': pid });
}
const fileOf = (url) => String(url || '').split('/').pop();

// Moves photos kept in the old place (inside the database) to file storage.
async function moveOldPhotos(pid) {
  const snap = await getDocs(query(collection(db, 'planners', pid, 'images'), orderBy('createdAt')));
  for (const d of snap.docs) {
    const { src, ...rest } = d.data();
    if (!String(src).startsWith('data:')) continue;
    const up = await uploadPhoto(pid, src);
    await updateDoc(doc(db, 'planners', pid), { [`photos.${d.id}`]: { ...rest, src: up.url } });
    await deleteDoc(d.ref);
  }
  await updateDoc(doc(db, 'planners', pid), { photosMoved: true });
}

async function readPhotos(pid) {
  let pl = null;
  try { pl = (await getDocFromCache(doc(db, 'planners', pid))).data(); } catch { /* not cached yet */ }
  if (!pl) pl = (await getDoc(doc(db, 'planners', pid))).data() || {};
  photoMaps.set(pid, pl.photos || {});
  if (pl.photosMoved) return byDate(pl.photos);
  // An older planner: show its photos from the old place while moving them.
  const old = await getDocs(query(collection(db, 'planners', pid, 'images'), orderBy('createdAt')));
  const list = [...byDate(pl.photos), ...old.docs.map((d) => ({ id: d.id, ...d.data() }))];
  moveOldPhotos(pid).catch((e) => console.warn('Photos will move next time', e));
  return list;
}

export function loadImages(pid, force = false) {
  if (force || !imageCache.has(pid)) {
    imageCache.set(pid, readPhotos(pid).catch((e) => { imageCache.delete(pid); throw e; }));
  }
  return imageCache.get(pid);
}

export async function addImage(pid, img) {
  const { src, ...rest } = img;
  const up = await uploadPhoto(pid, src);
  const id = fileOf(up.id).replace(/\.\w+$/, '');
  const data = { ...rest, src: up.url, createdAt: Date.now(), by: auth.currentUser?.uid || '' };
  await updateDoc(doc(db, 'planners', pid), { [`photos.${id}`]: data });
  // The live planner may already have added it (a partner's screen does the same).
  const next = [...(await loadImages(pid)).filter((i) => i.id !== id), { id, ...data }];
  imageCache.set(pid, Promise.resolve(next));
  return changed(pid, next);
}

export async function removeImage(pid, id) {
  const list = await loadImages(pid);
  const img = list.find((i) => i.id === id);
  if (img && String(img.src).startsWith('data:')) await deleteDoc(doc(db, 'planners', pid, 'images', id));
  else {
    await updateDoc(doc(db, 'planners', pid), { [`photos.${id}`]: deleteField() });
    if (img?.src?.startsWith(PAYMENTS_URL)) photoService('DELETE', `/img/${pid}/${fileOf(img.src)}`).catch(() => {});
  }
  const next = list.filter((i) => i.id !== id);
  imageCache.set(pid, Promise.resolve(next));
  return changed(pid, next);
}

export async function updateImage(pid, id, patch) {
  const list = await loadImages(pid);
  const img = list.find((i) => i.id === id);
  if (img && String(img.src).startsWith('data:')) await updateDoc(doc(db, 'planners', pid, 'images', id), patch);
  else await updateDoc(doc(db, 'planners', pid), Object.fromEntries(Object.entries(patch).map(([k, v]) => [`photos.${id}.${k}`, v])));
  const next = list.map((i) => (i.id === id ? { ...i, ...patch } : i));
  imageCache.set(pid, Promise.resolve(next));
  return changed(pid, next);
}

// Accepts an uploaded File, or an image web address (works when the site allows it).
export function compressImage(file, maxDim = 1000, maxChars = 140000) {
  return new Promise((resolve, reject) => {
    const isUrl = typeof file === 'string';
    const url = isUrl ? file : URL.createObjectURL(file);
    const img = new Image();
    if (isUrl) img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!isUrl) URL.revokeObjectURL(url);
      try {
      let dim = maxDim;
      for (let attempt = 0; attempt < 8; attempt++) {
        const scale = Math.min(1, dim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale); const h = Math.round(img.height * scale);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        for (const q of [0.72, 0.6, 0.5]) {
          const src = c.toDataURL('image/jpeg', q);
          if (src.length < maxChars) return resolve({ src, w, h });
        }
        dim = Math.round(dim * 0.8);
      }
      reject(new Error('Image too large'));
      } catch {
        reject(new Error('That website does not let other sites read its images. Save the picture (or take a screenshot) and upload it instead.'));
      }
    };
    img.onerror = () => {
      if (!isUrl) URL.revokeObjectURL(url);
      reject(new Error(isUrl ? 'Could not load an image from that link. Use a direct image link (right-click the picture, Copy image address), or save it and upload it.' : 'Could not read that image'));
    };
    img.src = url;
  });
}
