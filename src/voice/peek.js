import { useEffect, useState } from 'react';

// On a phone the voice panel covers the page. When voice mode points at something,
// shrink the panel to a small bar at the bottom so the couple can see it.
const small = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 900px)').matches;

export function usePeek() {
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    const on = () => { if (small()) setPeek(true); };
    window.addEventListener('rj-spot', on);
    return () => window.removeEventListener('rj-spot', on);
  }, []);
  return [peek, setPeek];
}
