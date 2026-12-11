import { useEffect, useRef, useState } from 'react';
import { Block, IconBtn } from './inputs.jsx';
import { addImage, compressImage, loadImages, MAX_IMAGES, removeImage, updateImage } from '../lib/store.js';

export function MoodboardBlock({ block, pid, t }) {
  const [all, setAll] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [tag, setTag] = useState('All');
  const [view, setView] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => { let on = true; loadImages(pid).then((l) => on && setAll(l)).catch((e) => on && setErr(e.message)); return () => { on = false; }; }, [pid]);

  const images = (all || []).filter((i) => i.board === block.board);
  const shown = tag === 'All' ? images : images.filter((i) => i.tag === tag);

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
      actions={<span className="pill">{(all?.length || 0)} / {MAX_IMAGES} photos</span>}
      hint="Photos are resized on your device before saving, so screenshots and phone photos are perfect."
    >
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
