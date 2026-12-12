// Point at something on screen for a few seconds: open what it lives in, scroll to it, glow.
// Used by voice mode when a couple asks how to do something.
import { openBus } from '../components/inputs.jsx';

const visible = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth;
};

function find(sel) {
  for (const alt of String(sel).split('|')) {
    const el = [...document.querySelectorAll(alt)].find(visible);
    if (el) return el;
  }
  return null;
}

let timer = null;
function glow(el) {
  document.querySelectorAll('.rj-spot').forEach((x) => x.classList.remove('rj-spot'));
  clearTimeout(timer);
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('rj-spot');
  timer = setTimeout(() => el.classList.remove('rj-spot'), 6000);
}

const openParts = (ids) => ids.length && openBus.dispatchEvent(new CustomEvent('set', { detail: { ids, open: true } }));

/**
 * spot: { sel, open?: [block types], openFirst?: bool }
 * section: the section now on screen ({ id, blocks }) or null; blockId/isHidden come from sections.js.
 */
export function spotlight(spot, { section, blockId, isHidden } = {}) {
  window.dispatchEvent(new CustomEvent('rj-spot'));
  if (!spot?.sel) return;
  const parts = section ? section.blocks.filter((b) => !isHidden(b)) : [];
  if (spot.open && parts.length) openParts(parts.filter((b) => spot.open.includes(b.type)).map((b) => `${section.id}:${blockId(b)}`));
  let tries = 0;
  const attempt = () => {
    const el = find(spot.sel);
    if (el) { glow(el); return; }
    if (tries === 0 && spot.openFirst && parts.length) {
      const first = parts.find((b) => b.title || ['budget', 'guests', 'seating', 'aesthetic'].includes(b.type));
      if (first) openParts([`${section.id}:${blockId(first)}`]);
    }
    if (++tries < 6) setTimeout(attempt, 250);
  };
  setTimeout(attempt, 200);
}
