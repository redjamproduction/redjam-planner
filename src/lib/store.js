import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  doc, onSnapshot, updateDoc, setDoc, getDoc, deleteDoc, serverTimestamp, collection, query, where, getDocs,
  arrayUnion, arrayRemove, addDoc, orderBy, deleteField,
} from 'firebase/firestore';
import { auth, db } from './firebase.js';

// ── Free-plan budget ─────────────────────────────────────────────
// One document per couple. Edits are batched: we wait until typing pauses
// (SAVE_DELAY) and then write only the blocks that changed, in ONE write.
// A couple editing for an hour typically costs ~30–80 writes.
const SAVE_DELAY = 2500;
const MAX_WAIT = 15000;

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

export async function listAllPlanners() {
  const snap = await getDocs(query(collection(db, 'planners'), orderBy('weddingDate')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function createPlanner({ nameA, nameB, weddingDate, location }) {
  const u = auth.currentUser;
  const ref = doc(collection(db, 'planners'));
  const code = newCode();
  await setDoc(ref, {
    ownerUid: u.uid, members: [u.uid], memberEmails: [u.email || ''],
    nameA, nameB, weddingDate: weddingDate || '', location: location || '',
    dateSetAt: weddingDate ? new Date().toISOString().slice(0, 10) : '',
    joinCode: code, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), data: {},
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

// A couple removes a planner, or a planner removes themselves.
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
    proUids: [u.uid], pros: { [u.uid]: { name: profile?.name || '', business: profile?.business || '' } },
    nameA, nameB, weddingDate: weddingDate || '', location: location || '',
    dateSetAt: weddingDate ? new Date().toISOString().slice(0, 10) : '',
    joinCode: code, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), data: {},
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
// Firebase Storage needs the paid plan, so images are shrunk in the browser
// (max 1000px, ~60–100 KB) and saved as small Firestore documents. They are
// only loaded when a mood board is opened, and only once per visit.
export const MAX_IMAGES = 60;
const imageCache = new Map(); // pid -> Promise<array>
export const imagesBus = new EventTarget();
const changed = (pid, list) => { imagesBus.dispatchEvent(new CustomEvent('change', { detail: { pid, list } })); return list; };

export function loadImages(pid, force = false) {
  if (force || !imageCache.has(pid)) {
    imageCache.set(pid, getDocs(query(collection(db, 'planners', pid, 'images'), orderBy('createdAt')))
      .then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })))
      .catch((e) => { imageCache.delete(pid); throw e; }));
  }
  return imageCache.get(pid);
}

export async function addImage(pid, img) {
  const data = { ...img, createdAt: Date.now(), by: auth.currentUser?.uid || '' };
  const r = await addDoc(collection(db, 'planners', pid, 'images'), data);
  const list = await loadImages(pid);
  const next = [...list, { id: r.id, ...data }];
  imageCache.set(pid, Promise.resolve(next));
  return changed(pid, next);
}

export async function removeImage(pid, id) {
  await deleteDoc(doc(db, 'planners', pid, 'images', id));
  const next = (await loadImages(pid)).filter((i) => i.id !== id);
  imageCache.set(pid, Promise.resolve(next));
  return changed(pid, next);
}

export async function updateImage(pid, id, patch) {
  await updateDoc(doc(db, 'planners', pid, 'images', id), patch);
  const next = (await loadImages(pid)).map((i) => (i.id === id ? { ...i, ...patch } : i));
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
