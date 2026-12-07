import type { StyleSpecification } from 'maplibre-gl';

/** OpenFreeMap's light vector style: free, no API key, shows place names and landmarks. */
export const LIGHT_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const COLOR_RE = /(?:hsla?|rgba?)\([^)]*\)|#[0-9a-fA-F]{3,8}\b/g;

function parseColor(s: string): Rgba | null {
  s = s.trim();
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
  }
  const m = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(s);
  if (!m) return null;
  const parts = m[2].split(/[\s,/]+/).filter(Boolean).map((p) => (p.endsWith('%') ? parseFloat(p) / 100 : parseFloat(p)));
  if (parts.length < 3 || parts.some(Number.isNaN)) return null;
  const a = parts[3] ?? 1;
  if (m[1].startsWith('rgb')) return { r: parts[0], g: parts[1], b: parts[2], a };
  const [r, g, b] = hslToRgb(parts[0], parts[1], parts[2]);
  return { r, g, b, a };
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = (((h % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    const v = t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
    return Math.round(v * 255);
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

/**
 * Dark-mode counterpart of a colour: lightness is inverted and squeezed into the 6..92% range, so
 * pale land becomes near-black and dark text becomes light. Alpha is kept.
 */
export function invertColor(s: string): string {
  const c = parseColor(s);
  if (!c) return s;
  const [h, sat, l] = rgbToHsl(c.r, c.g, c.b);
  const l2 = 0.06 + (1 - l) * 0.86;
  const [r, g, b] = hslToRgb(h, sat * 0.8, l2);
  return `rgba(${r},${g},${b},${+c.a.toFixed(3)})`;
}

const invertDeep = (v: unknown): unknown => {
  if (typeof v === 'string') return v.replace(COLOR_RE, (m) => invertColor(m));
  if (Array.isArray(v)) return v.map(invertDeep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, invertDeep(x)]));
  return v;
};

/** A dark version of a light style: every colour in every layer's paint is inverted. */
export function darkenStyle(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.map((l) => ('paint' in l && l.paint ? { ...l, paint: invertDeep(l.paint) as typeof l.paint } : l)) } as StyleSpecification;
}

let cache: Promise<{ light: StyleSpecification; dark: StyleSpecification }> | null = null;

/** Fetch the light style once and derive the dark one. */
export function loadMapStyles(): Promise<{ light: StyleSpecification; dark: StyleSpecification }> {
  cache ??= fetch(LIGHT_STYLE_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status} loading map style`);
      return r.json() as Promise<StyleSpecification>;
    })
    .then((light) => ({ light, dark: darkenStyle(light) }))
    .catch((e) => {
      cache = null;
      throw e;
    });
  return cache;
}
