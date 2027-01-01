import { useState } from 'react';
import { guestStats } from './Guests.jsx';
import { sectionProgress } from '../pages/Planner.jsx';
import { SECTIONS, visibleSections } from '../sections.js';
import { inviteLink } from '../lib/store.js';

// Couples at a glance: used by the Studio view (every couple) and by a
// wedding planner's "My couples" page (only the couples linked to them).
export function CoupleTable({ list, showPros = false, onBooked = null, empty = 'No couples yet.' }) {
  return (
    <div className="table-wrap">
      <table className="grid studio">
        <thead><tr><th>Couple</th><th>Wedding</th><th>Where</th><th>Progress</th><th>Guests</th><th>Shot list &amp; notes</th><th>Last edit</th></tr></thead>
        <tbody>
          {list.map((p) => <CoupleRow key={p.id} p={p} showPros={showPros} onBooked={onBooked} />)}
          {!list.length && <tr><td colSpan={7} className="empty">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function CoupleRow({ p, showPros, onBooked }) {
  const trialEnds = p.trialEndsAt?.toDate?.();
  const [copied, setCopied] = useState(false);
  const data = p.data || {};
  const vis = visibleSections(data);
  const prog = vis.reduce((a, s) => a + sectionProgress(s, data), 0) / (vis.length || 1);
  const g = guestStats(data.guests?.list);
  const photo = sectionProgress(SECTIONS.find((s) => s.id === 'photo'), data);
  const pros = Object.values(p.pros || {}).map((x) => (x.business ? `${x.name} (${x.business})` : x.name)).filter(Boolean);
  const copy = () => { navigator.clipboard?.writeText(inviteLink(p.joinCode)); setCopied(true); setTimeout(() => setCopied(false), 2500); };
  return (
    <tr>
      <td>
        <a href={`#/p/${p.id}`}><strong>{p.nameA} &amp; {p.nameB}</strong></a><br />
        {p.draft ? (
          <span className="small"><span className="pill">Waiting for couple to join</span> <button type="button" className="link-btn" onClick={copy}>{copied ? 'Link copied' : 'Copy their invite link'}</button></span>
        ) : <span className="muted small">{(p.memberEmails || []).filter(Boolean).join(', ')}</span>}
        {trialEnds && (
          <><br /><span className="small"><span className="pill">{trialEnds <= new Date() ? 'Trial ended' : `Trial until ${trialEnds.toLocaleDateString(undefined, { dateStyle: 'medium' })}`}</span>
            {onBooked && <> <button type="button" className="link-btn" onClick={() => onBooked(p)}>Booked: unlock</button></>}</span></>
        )}
        {showPros && pros.length > 0 && <><br /><span className="muted small">Planner: {pros.join(', ')}</span></>}
      </td>
      <td>{p.weddingDate ? new Date(`${p.weddingDate}T12:00`).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—'}</td>
      <td>{p.location || '—'}</td>
      <td><span className="progress inline"><span style={{ width: `${Math.round(prog * 100)}%` }} /></span> {Math.round(prog * 100)}%</td>
      <td>{g.total ? `${g.attending} / ${g.total}` : '—'}</td>
      <td><a href={`#/p/${p.id}/photo`}>{photo > 0 ? `${Math.round(photo * 100)}% filled` : 'Not started'}</a></td>
      <td className="muted small">{p.updatedAt?.toDate ? p.updatedAt.toDate().toLocaleDateString() : ''}</td>
    </tr>
  );
}
