import { useEffect, useRef, useState } from 'react';
import { Block, IconBtn } from './inputs.jsx';
import { addImage, compressImage, imagesBus, loadImages, MAX_IMAGES, removeImage, updateImage } from '../lib/store.js';
import { colorName, paletteFromImage } from '../lib/colors.js';

function Swatches({ src }) {
  const [pal, setPal] = useState(null);
  useEffect(() => { let on = true; paletteFromImage(src, 5).then((p) => on && setPal(p)); return () => { on = false; }; }, [src]);
  if (!pal?.length) return null;
  return <div className="img-sw">{pal.map((c, i) => <span key={i} style={{ background: c.hex, flexGrow: c.weight }} title={`${colorName(c.hex)} ${c.hex}`} />)}</div>;
}

export function MoodboardBlock({ block, pid, t, value, onChange }) {
  const [all, setAll] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [tag, setTag] = useState('All');
  const [view, setView] = useState(null);
  const [link, setLink] = useState('');
  const fileRef = useRef(null);

  useEffect(() => { let on = true; loadImages(pid).then((l) => on && setAll(l)).catch((e) => on && setErr(e.message)); return () => { on = false; }; }, [pid]);
  // Photos added elsewhere (e.g. from voice mode) show up here too.
  useEffect(() => {
    const on = (e) => { if (e.detail.pid === pid) setAll(e.detail.list); };
    imagesBus.addEventListener('change', on);
    return () => imagesBus.removeEventListener('change', on);
  }, [pid]);

  const images = (all || []).filter((i) => i.board === block.board);
  const shown = tag === 'All' ? images : images.filter((i) => i.tag === tag);

  const addLink = async (e) => {
    e.preventDefault();
    const url = link.trim(); if (!url) return;
    setErr('');
    if ((all?.length || 0) >= MAX_IMAGES) { setErr(`You've reached ${MAX_IMAGES} images across your boards.`); return; }
    setBusy('Adding from link…');
    try {
      const img = await compressImage(url);
      setAll(await addImage(pid, { ...img, board: block.board, caption: '', tag: tag !== 'All' ? tag : '' }));
      setLink('');
    } catch (x) { setErr(x.message); }
    setBusy('');
  };

  const upload = async (files) => {
    setErr('');
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    for (let n = 0; n < list.length; n++) {
      if ((all?.length || 0) + n >= MAX_IMAGES) { setErr(`You've reached ${MAX_IMAGES} images across your boards. Remove some, or save links instead.`); break; }
      setBusy(`Adding ${n + 1} of ${list.length}…`);
      try {
        const img = await compressImage(list[n]);
        setAll(await addImage(pid, { ...img, board: block.board, caption: '', tag: tag !== 'All' ? tag : '' }));
      } catch (e) { setErr(e.message); }
    }
    setBusy('');
  };

  return (
    <Block
      title={t(block.title)}
      summary={`${images.length} photos`}
      actions={<span className="pill">{(all?.length || 0)} / {MAX_IMAGES} photos</span>}
      hint="Photos are resized on your device before saving, so screenshots and phone photos are perfect."
    >
      {(value?.words || onChange) && (
        <label className="fld mood-words">
          <span className="lbl">In your words</span>
          <input className="in bare" value={value?.words || ''} placeholder="A few words for the feel, e.g. romantic, candlelit, garden" onChange={(e) => onChange?.({ ...(value || {}), words: e.target.value })} />
        </label>
      )}
      {block.tags && (
        <div className="seg wrap">
          {['All', ...block.tags].map((x) => <button type="button" key={x} className={tag === x ? 'on' : ''} onClick={() => setTag(x)}>{x}</button>)}
        </div>
      )}
      <div
        className="mood"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}
      >
        {all === null && !err && <p className="muted">Loading…</p>}
        {shown.map((img) => (
          <figure key={img.id}>
            <img src={img.src} alt={img.caption || 'Inspiration'} loading="lazy" onClick={() => setView(img)} />
            {block.colors && <Swatches src={img.src} />}
            <figcaption>
              <input
                className="in bare compact" placeholder="Caption" defaultValue={img.caption}
                onBlur={async (e) => { if (e.target.value !== img.caption) setAll(await updateImage(pid, img.id, { caption: e.target.value })); }}
              />
              {block.tags && (
                <select className="in compact bare tag-sel" value={img.tag || ''} aria-label="Category" onChange={async (e) => setAll(await updateImage(pid, img.id, { tag: e.target.value }))}>
                  <option value="">—</option>{block.tags.map((x) => <option key={x}>{x}</option>)}
                </select>
              )}
              <IconBtn label="Remove photo" className="ghost" onClick={async () => { if (window.confirm('Remove this photo?')) setAll(await removeImage(pid, img.id)); }}>×</IconBtn>
            </figcaption>
          </figure>
        ))}
        <button type="button" className="mood-add" onClick={() => fileRef.current?.click()} disabled={!!busy}>
          <span>{busy || '+ Add photos'}</span>
          {!busy && <small>or drop them here</small>}
        </button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
      </div>
      <form className="quick-add row link-add" onSubmit={addLink}>
        <input className="in" type="url" placeholder="…or paste an image link" value={link} onChange={(e) => setLink(e.target.value)} />
        <button type="submit" className="btn ghost" disabled={!!busy || !link}>Add</button>
      </form>
      {err && <p className="error">{err}</p>}
      {view && (
        <div className="lightbox" onClick={() => setView(null)} role="dialog">
          <img src={view.src} alt={view.caption || ''} />
          {view.caption && <p>{view.caption}</p>}
        </div>
      )}
    </Block>
  );
}
