import { PolicyLinks } from './Policies.jsx';
import { Logo } from '../components/Logo.jsx';
import { SALES } from '../sales-config.js';

// The front door for signed-out visitors. Two pages:
//   #/          for couples (one-time price)
//   #/planners  for wedding planners (yearly price)
// Words and prices live in src/sales-config.js.
const PAGES = {
  couple: {
    eyebrow: 'The wedding planner',
    title: <>Feel everything.<br />We’ll help you keep track of the rest.</>,
    lede: 'A private, beautiful place for the two of you (and your wedding planner) to plan every part of the day.',
    cta: 'Start planning',
    features: [
      ['Everything in one place', 'Nineteen sections, from your first mood board to the seating chart, packing lists and the last dance.'],
      ['Plan together', 'Your partner joins with a link and you both see changes as they happen, on phone or computer.'],
      ['Budget, guests and RSVPs', 'Track every deposit and payment, import your guest list from a spreadsheet or Zola, and seat everyone by dragging.'],
      ['A calm checklist', 'Tasks fitted to your wedding date, a planning board, and small celebrations as you tick things off.'],
      ['Talk it through', 'Prefer to talk? The voice guide asks the questions and fills in your planner as you answer.'],
      ['Made by Rezia & Jamal', 'Built from the planner we give our own couples, after years behind the camera at weddings.'],
    ],
    note: 'Pay once, plan until the big day and beyond. Joining your partner’s planner is always free. Have a link from us or your wedding planner? Just open it.',
    other: ['Are you a wedding planner?', '#/planners', 'See the planner plan'],
  },
  planner: {
    eyebrow: 'For wedding planners',
    title: <>Every couple’s plans,<br />in one calm place.</>,
    lede: 'See and help with the planners of the couples you work with. Set them up before the first meeting and hand them over when the couple is ready.',
    cta: 'Start your planner account',
    features: [
      ['My couples', 'Every couple you work with at a glance: wedding date, progress, guest count and their latest changes.'],
      ['Set up for them', 'Start a couple’s planner yourself, fill in what you know, then send them a link to take it over. You stay on as their planner.'],
      ['Your invite link', 'Couples open your link and start their planner free, already shared with you.'],
      ['Work in their plans', 'Budgets, guest lists, seating, timelines and vendor research, edited together and synced live.'],
      ['Couples join free', 'Couples you invite don’t need to buy anything, which makes saying yes easy.'],
      ['Made by Rezia & Jamal', 'Built by a wedding photo and film studio that has worked alongside planners for years.'],
    ],
    note: 'One yearly price for your planner account. Couples you invite or set up join free.',
    other: ['Planning your own wedding?', '#/', 'See the couples page'],
  },
};

export default function Sales({ audience = 'couple' }) {
  const k = audience === 'planner' ? 'planner' : 'couple';
  const page = PAGES[k];
  const plan = SALES[k];
  return (
    <div className="sales">
      <header className="sales-top">
        <Logo small />
        <div className="topbar-right">
          <a className="link-btn" href={page.other[1]}>{k === 'planner' ? 'For couples' : 'For planners'}</a>
          <a className="link-btn" href="#/signin">Sign in</a>
          <a className="btn ghost" href={`#/signup/${k}`}>Get started</a>
        </div>
      </header>

      <section className="sales-hero">
        <div className="sales-hero-text">
          <p className="eyebrow">{page.eyebrow}</p>
          <h1>{page.title}</h1>
          <p className="lede">{page.lede}</p>
          <div className="row-btns">
            <a className="btn" href={`#/signup/${k}`}>{page.cta}</a>
            <a className="btn ghost" href="#plan" onClick={(e) => { e.preventDefault(); document.getElementById('plan')?.scrollIntoView({ behavior: 'smooth' }); }}>See the price</a>
          </div>
        </div>
        <div className="sales-hero-photo" aria-hidden="true" />
      </section>

      <section className="sales-features">
        {page.features.map(([h, p]) => (
          <div key={h}><h3>{h}</h3><p className="muted">{p}</p></div>
        ))}
      </section>

      <section className="sales-plans" id="plan">
        <p className="eyebrow center">The price</p>
        <h2 className="center">Simple and all-inclusive</h2>
        <div className="plans single">
          <div className="plan-card">
            <p className="eyebrow">{plan.name}</p>
            <p className="price"><span>{plan.price}</span> <span className="muted small">{plan.per}</span></p>
            <p className="muted">{plan.blurb}</p>
            <ul>{plan.points.map((x) => <li key={x}>{x}</li>)}</ul>
            <a className="btn" href={`#/signup/${k}`}>Get started</a>
          </div>
        </div>
        <p className="muted center small">{page.note}</p>
        <p className="center small">{page.other[0]} <a className="link-btn" href={page.other[1]}>{page.other[2]}</a></p>
      </section>

      <footer className="sales-foot">
        <Logo small />
        <p className="muted small">© {new Date().getFullYear()} REDJAM Production LLC · <a className="link-btn" href="#/signin">Sign in</a></p>
        <PolicyLinks />
      </footer>
    </div>
  );
}
