import { useState } from 'react';
import { money, useIsMobile } from './inputs.jsx';

const itemPlanned = (i) => Number(i.actual) || Number(i.est) || 0;
const itemPaid = (i) => (i.paid ? itemPlanned(i) : Number(i.deposit) || 0);

// Single-hue charts in the brand oxblood: one stacked bar for the whole budget,
// and one bar per category showing where the money goes.
export function BudgetCharts({ plan, tot }) {
  const [tip, setTip] = useState(null);
  const mobile = useIsMobile();
  const cats = (plan.cats || []).map((c) => ({
    id: c.id, name: c.name,
    planned: c.items.reduce((a, i) => a + itemPlanned(i), 0),
    est: c.items.reduce((a, i) => a + (Number(i.est) || 0), 0),
    actual: c.items.reduce((a, i) => a + (Number(i.actual) || 0), 0),
    paid: c.items.reduce((a, i) => a + itemPaid(i), 0),
  })).filter((c) => c.planned > 0).sort((a, b) => b.planned - a.planned);

  const planned = cats.reduce((a, c) => a + c.planned, 0);
  const paid = cats.reduce((a, c) => a + c.paid, 0);
  const budget = tot.total;
  const scale = Math.max(budget, planned, 1);
  const over = budget > 0 && planned > budget;
  const seg = (v) => `${(v / scale) * 100}%`;
  const maxCat = Math.max(...cats.map((c) => c.planned), 1);

  if (!budget && !planned) {
    return <p className="muted chart-empty">Set your total budget and add estimates below to see where your money goes.</p>;
  }

  return (
    <div className="budget-charts">
      <figure className="chart">
        <figcaption className="lbl">{budget ? `${money(planned)} planned of ${money(budget)}` : `${money(planned)} planned`}{over ? ` · ${money(planned - budget)} over` : ''}</figcaption>
        <div className="stackbar" role="img" aria-label={`Paid ${money(paid)}, booked but unpaid ${money(planned - paid)}${budget ? `, unallocated ${money(Math.max(0, budget - planned))}` : ''}`}>
          {paid > 0 && <span className="s-paid" style={{ width: seg(paid) }} onMouseEnter={() => setTip({ k: 'bar', text: `Paid so far: ${money(paid)}` })} onMouseLeave={() => setTip(null)} />}
          {planned - paid > 0 && <span className="s-booked" style={{ width: seg(planned - paid) }} onMouseEnter={() => setTip({ k: 'bar', text: `Planned, still to pay: ${money(planned - paid)}` })} onMouseLeave={() => setTip(null)} />}
          {budget > planned && <span className="s-left" style={{ width: seg(budget - planned) }} onMouseEnter={() => setTip({ k: 'bar', text: `Not yet allocated: ${money(budget - planned)}` })} onMouseLeave={() => setTip(null)} />}
          {over && <i className="budget-line" style={{ left: seg(budget) }} title="Your total budget" />}
        </div>
        {tip?.k === 'bar' && <div className="chart-tip">{tip.text}</div>}
        <ul className="legend">
          <li><span className="sw s-paid" />Paid <strong>{money(paid)}</strong></li>
          <li><span className="sw s-booked" />Still to pay <strong>{money(planned - paid)}</strong></li>
          {budget > 0 && <li><span className="sw s-left" />{over ? 'Over budget' : 'Unallocated'} <strong>{money(Math.abs(budget - planned))}</strong></li>}
        </ul>
      </figure>

      {cats.length > 0 && (
        <figure className="chart">
          <figcaption className="lbl">Where the money goes</figcaption>
          <ul className="catbars">
            {cats.map((c) => {
              const pct = planned ? Math.round((c.planned / planned) * 100) : 0;
              return (
                <li
                  key={c.id}
                  onMouseEnter={() => setTip({ k: c.id })} onMouseLeave={() => setTip(null)} onClick={() => mobile && setTip(tip?.k === c.id ? null : { k: c.id })}
                  aria-label={`${c.name}: ${money(c.planned)}, ${pct}% of planned spend`}
                >
                  <span className="cat-name">{c.name}</span>
                  <span className="cat-track"><span className="cat-fill" style={{ width: `${(c.planned / maxCat) * 100}%` }}><span className="cat-paid" style={{ width: `${c.planned ? (c.paid / c.planned) * 100 : 0}%` }} /></span></span>
                  <span className="cat-val">{money(c.planned)} <span className="muted">{pct}%</span></span>
                  {tip?.k === c.id && (
                    <span className="chart-tip inline">Estimated {money(c.est)} · Actual {money(c.actual)} · Paid {money(c.paid)}</span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="muted small">Darker part of each bar = already paid. Planned uses the actual cost where you have it, otherwise the estimate.</p>
        </figure>
      )}
    </div>
  );
}
