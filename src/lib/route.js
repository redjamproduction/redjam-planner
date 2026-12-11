import { useEffect, useState } from 'react';

const parse = () => (window.location.hash.replace(/^#/, '') || '/').split('/').filter(Boolean);

export function useRoute() {
  const [parts, setParts] = useState(parse);
  useEffect(() => {
    const on = () => { setParts(parse()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts;
}

export function go(path, replace = false) {
  const url = `#${path}`;
  if (replace) { window.history.replaceState(null, '', url); window.dispatchEvent(new HashChangeEvent('hashchange')); } else window.location.hash = url;
}
