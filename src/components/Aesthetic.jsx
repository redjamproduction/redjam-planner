import { useEffect, useState } from 'react';
import { Block, uid } from './inputs.jsx';
import { imagesBus, loadImages } from '../lib/store.js';
import { colorName, describe, mergePalettes, paletteFromImage, shade, tint } from '../lib/colors.js';

// Reads every photo on the inspiration board and suggests palettes and words.
export function AestheticBlock({ pid, data = {}, update }) {
  const [images, setImages] = useState(null);
  const [pals, setPals] = useState([]);
  const [added, setAdded] = useState('');

  useEffect(() => {
    let on = true;
    const pick = (l) => l.filter((i) => i.board === 'inspiration');
    loadImages(pid).then((l) => on && setImages(pick(l))).catch(() => on && setImages([]));
    const onChange = (e) => { if (e.detail.pid === pid) setImages(pick(e.detail.list)); };
    imagesBus.addEventListener('change', onChange);
    return () => { on = false; imagesBus.removeEventListener('change', onChange); };
  }, [pid]);

  useEffect(() => {
    if (!images) return undefined;
    let on = true;
    Promise.all(images.map((i) => paletteFromImage(i.src, 5))).then((p) => on && setPals(p.filter((x) => x.length)));
    return () => { on = false; };
  }, [images]);

  const main = mergePalettes(pals, 6);
  const { words, line } = describe(main);
  const current = data.palette || [];
  const options = main.length ? [
    { name: 'From your photos', colors: main.map((c) => c.hex) },
    { name: 'Light & airy', colors: main.map((c, i) => tint(c.hex, [0.55, 0.45, 0.35, 0.6, 0.5, 0.4][i] || 0.5)) },
    { name: 'Deep & moody', colors: main.map((c, i) => shade(c.hex, [0.45, 0.35, 0.25, 0.5, 0.3, 0.4][i] || 0.35)) },
  ] : [];

  const addColor = (hex) => {
    if (current.some((c) => c.hex.toLowerCase() === hex.toLowerCase()) || current.length >= 10) return;
    update('inspiration', 'palette', [...current, { id: uid(), hex, name: colorName(hex) }]);
    setAdded(`${colorName(hex)} added to your palette`);
  };
  const usePalette = (colors) => {
    update('inspiration', 'palette', colors.map((hex) => ({ id: uid(), hex, name: colorName(hex) })));
    setAdded('Palette saved below');
  };
  const saveWords = () => {
    const look = data.look || {};
    const text = `${words.join(' · ')}\n${line}`;
    update('inspiration', 'look', { ...look, theme: look.theme ? `${look.theme}\n\n${text}` : text });
    setAdded('Saved to your look & feel');
  };

  return (
    <Block
      title="Your aesthetic"
      summary={words.length ? words.slice(0, 3).join(' · ') : 'Add photos to begin'}
      hint="Suggested from the colors and light in your mood board photos. Add more photos and it updates."
    >
      {images === null && <p className="muted">Reading your photos…</p>}
      {images && !images.length && <p className="muted">Add a few photos to your mood board above and we’ll suggest colors, palettes and words for your vision.</p>}
      {main.length > 0 && (
        <div className="aesthetic">
          <div className="words">
            {words.map((w) => <span key={w} className="word">{w}</span>)}
          </div>
          <p className="aesthetic-line">{line}</p>
          <div className="row-btns"><button type="button" className="link-btn" onClick={saveWords}>Save these words to our look &amp; feel</button></div>

          <h4 className="sub">Colors we found</h4>
          <div className="found">
            {main.map((c, i) => (
              <button type="button" key={i} className="found-c" onClick={() => addColor(c.hex)} title="Add to our palette">
                <span className="chip-s" style={{ background: c.hex }} />
                <span className="nm">{colorName(c.hex)}</span>
                <span className="hx">{c.hex}</span>
                <span className="plus">+ Add</span>
              </button>
            ))}
          </div>

          <h4 className="sub">Suggested palettes</h4>
          <div className="pal-options">
            {options.map((o) => (
              <div key={o.name} className="pal-opt">
                <div className="pal-strip">{o.colors.map((h, i) => <span key={i} style={{ background: h }} title={`${colorName(h)} ${h}`} />)}</div>
                <div className="pal-meta"><span className="lbl">{o.name}</span><button type="button" className="link-btn" onClick={() => usePalette(o.colors)}>Use this palette</button></div>
              </div>
            ))}
          </div>
          {added && <p className="note">{added}.</p>}
        </div>
      )}
    </Block>
  );
}
