import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { BUSINESS } from '../sales-config.js';
import { Logo } from './Logo.jsx';

const HOUR = 3600000;
const MAX_TIMEOUT = 2 ** 31 - 1;

// True once a trial's end time has passed. Flips by itself while the page is open.
export function useTrialOver(endsAt) {
  const end = endsAt?.toMillis ? endsAt.toMillis() : 0;
  const [, tick] = useState(0);
  const over = !!end && end <= Date.now();
  useEffect(() => {
    if (!end || over) return undefined;
    const t = setTimeout(() => tick((n) => n + 1), Math.min(end - Date.now() + 50, MAX_TIMEOUT));
    return () => clearTimeout(t);
  });
  return over;
}

export const trialEndText = (endsAt) => endsAt.toDate().toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function TrialBanner({ endsAt }) {
  const left = endsAt.toMillis() - Date.now();
  const days = Math.ceil(left / (24 * HOUR));
  return (
    <p className="trial-banner" role="status">
      <strong>{left < 24 * HOUR ? 'Last day of your trial.' : `${days} days left in your trial.`}</strong>{' '}
      It’s open until {trialEndText(endsAt)}. Once you book with us it’s yours with no time limit.
    </p>
  );
}

// What a lead sees when the trial is over. Nothing is deleted: booking
// (Studio → "Booked: unlock") opens the same planner again, straight away.
export function TrialEnded({ names = '', page = true }) {
  const body = (
    <>
      <p className="eyebrow">{names || 'Your trial'}</p>
      <h1>Your trial has ended</h1>
      <p className="muted">{names ? 'Everything you planned is saved. ' : ''}Once you book with us, your planner opens {names ? 'again just as you left it' : 'up'}, with no time limit.</p>
      <p><a className="btn" href={`mailto:${BUSINESS.email}?subject=${encodeURIComponent('We’d like to book')}`}>Email us to book</a></p>
      <p className="muted small">{BUSINESS.email}</p>
    </>
  );
  if (!page) return <div className="trial-ended">{body}</div>;
  return (
    <div className="center-page trial-ended">
      <Logo />
      <div>{body}</div>
      <button type="button" className="link-btn" onClick={() => signOut(auth)}>Sign out</button>
    </div>
  );
}
