import { Logo } from '../components/Logo.jsx';
import { BUSINESS as B, SALES } from '../sales-config.js';

// Plain-language terms, privacy and refund pages (#/terms, #/privacy, #/refunds).
// Linked from the sales page footer, sign-up and checkout. Review with your
// own advisor; the business details live in src/sales-config.js.
const mail = <a href={`mailto:${B.email}`}>{B.email}</a>;

const PAGES = {
  refunds: {
    title: 'Refund policy',
    body: (
      <>
        <p><strong>Couples ({SALES.couple.price} {SALES.couple.per}).</strong> If the planner isn’t right for you, email {mail} within {B.refundDays} days of buying and we’ll refund you in full. No forms, no questions needed.</p>
        <p><strong>Wedding planners ({SALES.planner.price} {SALES.planner.per}).</strong> Your plan renews once a year. You can cancel any time by emailing {mail}; you keep access until the end of the year you paid for. If you ask within {B.refundDays} days of a payment (your first one, or a renewal), we’ll refund that payment in full.</p>
        <p>Refunds go back to the card you paid with, usually within 5 to 10 business days. When a payment is refunded, the account can no longer start new planners. Planners you already made stay readable, and your partner and wedding planner keep their own access.</p>
      </>
    ),
  },
  terms: {
    title: 'Terms of use',
    body: (
      <>
        <p>The Wedding Planner is made by {B.name} (“we”). By creating an account you agree to these terms.</p>
        <p><strong>Your account.</strong> Keep your sign-in private. You’re responsible for what happens in your planner, including who you invite to it (your partner, family, or wedding planner). You can remove people you’ve invited at any time.</p>
        <p><strong>Paying.</strong> Payments are handled by Stripe. Couples pay once; wedding planners pay yearly until they cancel. Prices are shown before you pay. See the <a href="#/refunds">refund policy</a>.</p>
        <p><strong>Your content.</strong> What you put in your planner (guests, budgets, notes, photos) stays yours. You give us permission to store and show it to you and the people you invite, only to run the planner. Only upload photos you have the right to use.</p>
        <p><strong>Fair use.</strong> Please don’t use the planner for anything unlawful, to harm others, or to try to get into accounts that aren’t yours. We may close accounts that do.</p>
        <p><strong>The service.</strong> We work hard to keep the planner running and your data safe, but it’s provided as is, and we can’t promise it will never be unavailable. Keep your own copy of anything critical (the guest list and budget can be exported to Excel). To the extent the law allows, our total responsibility to you is limited to what you paid us in the last 12 months.</p>
        <p><strong>Changes.</strong> If these terms change in a way that matters, we’ll tell you in the app or by email. Questions: {mail}.</p>
      </>
    ),
  },
  privacy: {
    title: 'Privacy policy',
    body: (
      <>
        <p>{B.name} runs the Wedding Planner. This explains what we keep and why.</p>
        <p><strong>What we keep.</strong> Your name and email for your account, and what you put in your planner: guests (names, contact details, RSVPs, meals), budgets, notes and mood-board photos. If you buy, Stripe handles your card; we only see your email, the plan and the amount, never your card number.</p>
        <p><strong>Who sees it.</strong> You, the people you invite to your planner, and our studio when you ask us to help. We don’t sell your information or share it for advertising.</p>
        <p><strong>Services we use.</strong> Google Firebase (sign-in and storage), Cloudflare (payments and photo storage), Stripe (payments), and Google Gemini for the optional voice planner: what you say to the voice planner is sent to Google to understand it and answer you, and may be used by Google to improve its services. You can always use the planner without voice.</p>
        <p><strong>Photos.</strong> Mood-board photos are stored at private, hard-to-guess web addresses so they load quickly; anyone you share such an address with could open it.</p>
        <p><strong>Your choices.</strong> You can edit or delete anything in your planner at any time. To delete your account and planner completely, or to get a copy of your data, email {mail} and we’ll do it within 30 days.</p>
        <p><strong>Cookies.</strong> We only use what’s needed to keep you signed in and the planner working on your device. No advertising cookies.</p>
      </>
    ),
  },
};

export const POLICY_ROUTES = Object.keys(PAGES);

export default function Policies({ page }) {
  const p = PAGES[page] || PAGES.terms;
  return (
    <div className="policy">
      <header className="topbar"><a href="#/" aria-label="Home"><Logo small /></a></header>
      <main className="policy-main">
        <p className="eyebrow">Last updated {B.updated}</p>
        <h1>{p.title}</h1>
        {p.body}
        <PolicyLinks />
      </main>
    </div>
  );
}

export function PolicyLinks() {
  return (
    <p className="muted small policy-links">
      <a className="link-btn" href="#/terms">Terms</a> · <a className="link-btn" href="#/privacy">Privacy</a> · <a className="link-btn" href="#/refunds">Refunds</a> · <a className="link-btn" href={`mailto:${B.email}`}>Contact</a>
    </p>
  );
}
