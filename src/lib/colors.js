// On-device color analysis for inspiration photos. Free, private and instant:
// nothing is sent anywhere.

const toHex = ([r, g, b]) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
export const hexToRgb = (h) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

export function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  let h = 0; let s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
function hslToRgb([h, s, l]) {
  const k = (n) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

const dist = (a, b) => (a[0] - b[0]) ** 2 * 0.3 + (a[1] - b[1]) ** 2 * 0.59 + (a[2] - b[2]) ** 2 * 0.11;

// Weighted k-means over pixels (or over other palettes' swatches).
function kmeans(points, k, iters = 12) {
  if (!points.length) return [];
  const sorted = [...points].sort((a, b) => b.w - a.w);
  const cents = [sorted[0].c.slice()];
  while (cents.length < k && cents.length < points.length) {
    // farthest-point seeding gives distinct colors
    let best = null; let bd = -1;
    for (const p of points) { const d = Math.min(...cents.map((c) => dist(c, p.c))) * Math.sqrt(p.w); if (d > bd) { bd = d; best = p; } }
    if (!best || bd <= 0) break;
    cents.push(best.c.slice());
  }
  let groups = [];
  for (let it = 0; it < iters; it++) {
    groups = cents.map(() => ({ sum: [0, 0, 0], w: 0 }));
    for (const p of points) {
      let bi = 0; let bd = Infinity;
      cents.forEach((c, i) => { const d = dist(c, p.c); if (d < bd) { bd = d; bi = i; } });
      const g = groups[bi]; g.w += p.w; g.sum[0] += p.c[0] * p.w; g.sum[1] += p.c[1] * p.w; g.sum[2] += p.c[2] * p.w;
    }
    groups.forEach((g, i) => { if (g.w) cents[i] = g.sum.map((v) => v / g.w); });
  }
  const total = groups.reduce((a, g) => a + g.w, 0) || 1;
  return cents.map((c, i) => ({ hex: toHex(c), rgb: c.map(Math.round), weight: groups[i].w / total }))
    .filter((c) => c.weight > 0.02).sort((a, b) => b.weight - a.weight);
}

const cache = new Map();
export function paletteFromImage(src, k = 5) {
  if (cache.has(src)) return cache.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const n = 64; const c = document.createElement('canvas');
        const sc = n / Math.max(img.width, img.height);
        c.width = Math.max(1, Math.round(img.width * sc)); c.height = Math.max(1, Math.round(img.height * sc));
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        const pts = [];
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) pts.push({ c: [d[i], d[i + 1], d[i + 2]], w: 1 });
        resolve(kmeans(pts, k));
      } catch { resolve([]); }
    };
    img.onerror = () => resolve([]);
    img.src = src;
  });
  cache.set(src, p);
  return p;
}

// Merge several photos' palettes into one suggestion.
export function mergePalettes(palettes, k = 6) {
  const pts = palettes.flatMap((p) => p.map((c) => ({ c: c.rgb, w: c.weight })));
  return kmeans(pts, k, 10);
}

// Friendly wedding color names.
export const NAMES = [
  ['Ivory', '#fffff0'], ['Cream', '#f3ead7'], ['Champagne', '#e8d6b3'], ['Sand', '#d8c3a5'], ['Greige', '#bdb5a9'], ['Taupe', '#8b7d6b'],
  ['Mocha', '#6f4e37'], ['Espresso', '#3b2a20'], ['Charcoal', '#36363a'], ['Black', '#111111'], ['White', '#fafafa'], ['Dove grey', '#b7b7b7'],
  ['Blush', '#f2c9c3'], ['Dusty rose', '#c99a9a'], ['Mauve', '#a87f8d'], ['Rose', '#d9798a'], ['Coral', '#ef8a6f'], ['Peach', '#f6c5a5'],
  ['Terracotta', '#c4673f'], ['Rust', '#9c4a2a'], ['Burgundy', '#6d1f2c'], ['Wine', '#5a1d2a'], ['Oxblood', '#72403e'], ['Red', '#b8282e'],
  ['Marigold', '#e3a135'], ['Gold', '#c9a24a'], ['Butter', '#f1e2a4'], ['Olive', '#7a7a46'], ['Sage', '#a3b18a'], ['Eucalyptus', '#7f9c8c'],
  ['Emerald', '#2f6b4f'], ['Forest', '#2c3f30'], ['Mint', '#c7e3d4'], ['Dusty blue', '#8fa6b8'], ['Powder blue', '#c3d5e6'], ['Slate', '#5f6f7d'],
  ['Navy', '#1f2c46'], ['Teal', '#2f6f73'], ['Lavender', '#c4b7d8'], ['Lilac', '#b39cc5'], ['Plum', '#5f3a5b'],
];
const NAME_RGB = NAMES.map(([n, h]) => [n, hexToRgb(h)]);
export function colorName(hex) {
  const c = hexToRgb(hex);
  let best = NAMES[0][0]; let bd = Infinity;
  for (const [n, r] of NAME_RGB) { const d = dist(c, r); if (d < bd) { bd = d; best = n; } }
  return best;
}

export const tint = (hex, amt) => { const [h, s, l] = rgbToHsl(hexToRgb(hex)); return toHex(hslToRgb([h, s * (1 - amt * 0.5), l + (1 - l) * amt])); };
export const shade = (hex, amt) => { const [h, s, l] = rgbToHsl(hexToRgb(hex)); return toHex(hslToRgb([h, s * (1 - amt * 0.35), l * (1 - amt)])); };

// Turn a palette into aesthetic words. These are read from color, light and
// contrast, so they describe the mood of the photos rather than their objects.
export function describe(palette) {
  if (!palette.length) return { words: [], line: '' };
  const hsl = palette.map((c) => ({ ...c, hsl: rgbToHsl(c.rgb) }));
  const W = (fn) => hsl.reduce((a, c) => a + (fn(c) ? c.weight : 0), 0);
  const avg = (i) => hsl.reduce((a, c) => a + c.hsl[i] * c.weight, 0);
  const L = avg(2); const S = avg(1);
  const fam = (lo, hi, minS = 0.18) => W(({ hsl: [h, s, l] }) => s >= minS && l > 0.12 && l < 0.92 && (lo <= hi ? h >= lo && h < hi : h >= lo || h < hi));
  const neutral = W(({ hsl: [, s, l] }) => s < 0.18 || l > 0.92 || l < 0.12);
  const dark = W(({ hsl: [, , l] }) => l < 0.25);
  const light = W(({ hsl: [, , l] }) => l > 0.78);
  const pinks = fam(330, 15) * (L > 0.55 ? 1 : 0.4) + W(({ hsl: [h, s, l] }) => (h >= 340 || h < 20) && l > 0.68 && s > 0.12);
  const reds = W(({ hsl: [h, s, l] }) => (h >= 340 || h < 15) && s > 0.25 && l < 0.45);
  const earth = W(({ hsl: [h, s, l] }) => h >= 15 && h < 40 && s >= 0.25 && l > 0.15 && l < 0.7);
  const golds = fam(40, 60, 0.3);
  const greens = fam(70, 170, 0.1);
  const blues = fam(180, 250, 0.12);
  const purples = fam(250, 330, 0.12);
  const contrast = Math.max(...hsl.map((c) => c.hsl[2])) - Math.min(...hsl.map((c) => c.hsl[2]));

  const scored = [
    [light > 0.45 && S < 0.35, 'Light & airy'], [L > 0.7 && S < 0.25, 'Soft'], [L > 0.75, 'Ethereal'],
    [dark > 0.35, 'Moody'], [dark > 0.3 && (reds + golds) > 0.1, 'Candlelit'], [dark > 0.45, 'Dramatic'],
    [neutral > 0.55, 'Timeless'], [neutral > 0.6 && S < 0.15, 'Minimal'], [neutral > 0.45 && L > 0.5, 'Refined'],
    [pinks > 0.15, 'Romantic'], [pinks > 0.25, 'Blush'],
    [reds > 0.12, 'Rich'], [reds > 0.12 && dark > 0.15, 'Jewel-toned'],
    [earth > 0.15, 'Earthy'], [earth > 0.15 && golds > 0.05, 'Sun-warmed'], [earth > 0.2 && S > 0.35, 'Desert'],
    [golds > 0.12, 'Golden hour'], [golds > 0.08 && neutral > 0.3, 'Gilded'],
    [greens > 0.15, 'Garden'], [greens > 0.2, 'Botanical'], [greens > 0.12 && earth > 0.08, 'Organic'],
    [blues > 0.15, 'Serene'], [blues > 0.15 && L > 0.5, 'Coastal'], [blues > 0.15 && dark > 0.2, 'Classic navy'],
    [purples > 0.12, 'Whimsical'],
    [S > 0.5, 'Vibrant'], [S > 0.45 && L > 0.5, 'Joyful'],
    [contrast > 0.7 && neutral > 0.5, 'Modern'], [contrast > 0.75 && dark > 0.2 && light > 0.2, 'Black-tie'],
    [(earth + golds + reds) > 0.35 && L < 0.55, 'Autumnal'], [S < 0.3 && L > 0.45 && L < 0.7, 'Muted'],
  ];
  const words = [...new Set(scored.filter(([ok]) => ok).map(([, w]) => w))].slice(0, 6);
  if (!words.length) words.push(L > 0.5 ? 'Soft' : 'Moody', S > 0.35 ? 'Colorful' : 'Understated');

  const named = [...new Set(palette.slice(0, 3).map((c) => colorName(c.hex).toLowerCase()))];
  const list = named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0];
  const mood = L > 0.65 ? 'bright and gentle' : L < 0.4 ? 'deep and intimate' : 'warm and grounded';
  const line = `Your inspiration leans ${words.slice(0, 2).join(' and ').toLowerCase()}: ${mood}, built around ${list}.`;
  return { words, line };
}
