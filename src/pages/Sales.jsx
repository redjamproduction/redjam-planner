import { Logo } from '../components/Logo.jsx';
import { SALES } from '../sales-config.js';

// The front door for signed-out visitors: what the planner is, the two
// plans, and sign in. Words and prices live in src/sales-config.js.
const FEATURES = [
  ['Everything in one place', 'Nineteen sections, from your first mood board to the seating chart, packing lists and the last dance.'],
  ['Plan together', 'Your partner joins with a link and you both see changes as they happen, on phone or computer.'],
  ['Budget, guests and RSVPs', 'Track every deposit and payment, import your guest list from a spreadsheet or Zola, and seat everyone by dragging.'],
  ['A calm checklist', 'Tasks fitted to your wedding date, a planning board, and small celebrations as you tick things off.'],
  ['Talk it through', 'Prefer to talk? The voice guide asks the questions and fills in your planner as you answer.'],
  ['Made by Rezia & Jamal', 'Built from the planner we give our own couples, after years behind the camera at weddings.'],
];

export default function Sales() {
  return (
    <div className="sales">
      <header className="sales-top">
        <Logo small />
        <div className="topbar-right">
          <a className="link-btn" href="#/signin">Sign in</a>
          <a className="btn ghost" href="#/signup/couple">Get started</a>
        </div>
      </header>

      <section className="sales-hero">
        <div className="sales-hero-text">
          <p className="eyebrow">The wedding planner</p>
          <h1>Feel everything.<br />We’ll help you keep track of the rest.</h1>
          <p className="lede">A private, beautiful place for the two of you (and your wedding planner) to plan every part of the day.</p>
          <div className="row-btns">
            <a className="btn" href="#/signup/couple">Start planning</a>
            <a className="btn ghost" href="#/signup/planner">I’m a wedding planner</a>
          </div>
        </div>
        <div className="sales-hero-photo" aria-hidden="true" />
      </section>

      <section className="sales-features">
        {FEATURES.map(([h, p]) => (
          <div key={h}><h3>{h}</h3><p className="muted">{p}</p></div>
        ))}
      </section>

      <section className="sales-plans" id="plans">
        <p className="eyebrow center">Plans</p>
        <h2 className="center">Choose yours</h2>
        <div className="plans">
          {['couple', 'planner'].map((k) => {
            const p = SALES[k];
            return (
              <div key={k} className="plan-card">
                <p className="eyebrow">{p.name}</p>
                <p className="price"><span>{p.price}</span> <span className="muted small">{p.per}</span></p>
                <p className="muted">{p.blurb}</p>
                <ul>{p.points.map((x) => <li key={x}>{x}</li>)}</ul>
                <a className="btn" href={`#/signup/${k}`}>Get started</a>
              </div>
            );
          })}
        </div>
        <p className="muted center small">Joining your partner’s planner is always free. Have a link from us or your wedding planner? Just open it.</p>
      </section>

      <footer className="sales-foot">
        <Logo small />
        <p className="muted small">© {new Date().getFullYear()} REDJAM Production LLC · <a className="link-btn" href="#/signin">Sign in</a></p>
      </footer>
    </div>
  );
}
