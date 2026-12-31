/**
 * Marker lettering drawn as strokes, so the game needs no font files and works offline.
 * Each glyph: [advance width, SVG path] on a grid 6 units tall, baseline at y = 6.
 */
const RING = 'M2.1 0C-.7 0-.7 6 2.1 6C4.9 6 4.9 0 2.1 0';
const BOWL = 'M0 6V0H2.2C4.4 0 4.4 3.2 2.2 3.2H0';
const GLYPHS = {
  A: [4, 'M0 6L2 0L4 6M.8 3.9H3.2'],
  B: [3.9, 'M0 0V6M0 0H2C3.9 0 3.9 2.8 2 2.8H0M2 2.8C4.4 2.8 4.4 6 2 6H0'],
  C: [3.9, 'M3.9 1C2.9-.4 0-.4 0 3C0 6.4 2.9 6.4 3.9 5'],
  D: [4, 'M0 0V6M0 0H1.5C4.9 0 4.9 6 1.5 6H0'],
  E: [3.4, 'M3.4 0H0V6H3.4M0 2.9H2.8'],
  F: [3.3, 'M3.4 0H0V6M0 2.9H2.8'],
  G: [4.1, 'M3.9 1C2.9-.4 0-.4 0 3C0 6.5 4.1 6.6 4.1 3.4H2.4'],
  H: [3.8, 'M0 0V6M3.8 0V6M0 3H3.8'],
  I: [0.2, 'M.1 0V6'],
  J: [3, 'M3 0V4.4C3 6.5 0 6.5 0 4.6'],
  K: [3.8, 'M0 0V6M3.6 0L0 3.5M1.2 2.5L3.8 6'],
  L: [3.2, 'M0 0V6H3.2'],
  M: [4.8, 'M0 6V0L2.4 3.8L4.8 0V6'],
  N: [3.9, 'M0 6V0L3.9 6V0'],
  O: [4.2, RING],
  P: [3.8, BOWL],
  Q: [4.3, RING + 'M2.6 4.4L4.3 6.5'],
  R: [3.9, BOWL + 'M1.7 3.2L3.9 6'],
  S: [3.8, 'M3.7.8C2.8-.4.2-.3.2 1.5C.2 3.3 3.8 2.6 3.8 4.5C3.8 6.4.8 6.4 0 5'],
  T: [4, 'M0 0H4M2 0V6'],
  U: [3.9, 'M0 0V4C0 6.7 3.9 6.7 3.9 4V0'],
  V: [4, 'M0 0L2 6L4 0'],
  W: [5.4, 'M0 0L1.3 6L2.7 1.6L4.1 6L5.4 0'],
  X: [3.8, 'M0 0L3.8 6M3.8 0L0 6'],
  Y: [3.8, 'M0 0L1.9 3L3.8 0M1.9 3V6'],
  Z: [3.8, 'M0 0H3.8L0 6H3.8'],
  0: [3.8, 'M1.9 0C-.6 0-.6 6 1.9 6C4.4 6 4.4 0 1.9 0'],
  1: [1.5, 'M0 1.2L1.4 0V6'],
  2: [3.8, 'M.1 1.4C.4-.5 3.7-.5 3.6 1.7C3.5 3.2 1 4.4 0 6H3.8'],
  3: [3.8, 'M.2.7C1-.4 3.5-.3 3.5 1.4C3.5 2.8 2 2.8 1.4 2.8C2.2 2.8 3.8 3 3.8 4.4C3.8 6.4.8 6.4 0 5.1'],
  4: [4, 'M2.8 6V0L0 4.2H4'],
  5: [3.8, 'M3.5 0H.5L.3 2.6C1.4 1.9 3.8 2 3.8 4C3.8 6.4.9 6.5 0 5.1'],
  6: [3.8, 'M3.3.2C1.2.4 0 2.2 0 4C0 6.7 3.8 6.6 3.8 4.2C3.8 2 .6 2 .1 4'],
  7: [3.8, 'M0 0H3.8L1.4 6'],
  8: [3.8, 'M1.9 2.8C-.3 2.6-.1 0 1.9 0C3.9 0 4.1 2.6 1.9 2.8C-.7 3.1-.6 6 1.9 6C4.4 6 4.5 3.1 1.9 2.8'],
  9: [3.8, 'M.5 5.8C2.6 5.6 3.8 3.8 3.8 2C3.8-.7 0-.6 0 1.8C0 4 3.2 4 3.7 2'],
  '!': [0.2, 'M.1 0V4M.1 5.8V6'],
  '¡': [0.2, 'M.1 0V.2M.1 2V6'],
  '?': [3.3, 'M0 1.2C.3-.5 3.4-.4 3.3 1.5C3.2 2.8 1.7 2.8 1.7 4.2M1.7 5.8V6'],
  '¿': [3.3, 'M3.3 4.8C3 6.5-.1 6.4 0 4.5C.1 3.2 1.6 3.2 1.6 1.8M1.6 0V.2'],
  '.': [0.2, 'M.1 5.8V6'],
  ',': [0.5, 'M.4 5.6L0 6.8'],
  "'": [0.3, 'M.2 0L.1 1.4'],
  ':': [0.2, 'M.1 2V2.2M.1 5V5.2'],
  '-': [2.2, 'M0 3.2H2.2'],
  '+': [3, 'M0 3.3H3M1.5 1.8V4.8'],
  '/': [2.6, 'M0 6L2.6 0'],
  '%': [4.2, 'M0 6L4.2 0M.9 0C-.3 0-.3 2 .9 2C2.1 2 2.1 0 .9 0M3.3 4C2.1 4 2.1 6 3.3 6C4.5 6 4.5 4 3.3 4'],
  ' ': [1.9, ''],
};
const ACCENT = { Á: 'A', É: 'E', Í: 'I', Ó: 'O', Ú: 'U' };
for (const [c, base] of Object.entries(ACCENT)) {
  const [w, d] = GLYPHS[base];
  GLYPHS[c] = [w, `${d}M${(w / 2 - 0.4).toFixed(2)}-1L${(w / 2 + 0.6).toFixed(2)}-2`];
}
GLYPHS['Ñ'] = [3.9, GLYPHS.N[1] + 'M.8-1.1C1.4-2.1 2.4-.5 3.1-1.5'];

const GAP = 1.35;
export const canWrite = (text) => [...text.toUpperCase()].every((c) => GLYPHS[c]);

export function inkWidth(text, size) {
  const chars = [...text.toUpperCase()];
  const units = chars.reduce((w, c) => w + (GLYPHS[c] ?? GLYPHS[' '])[0] + GAP, -GAP);
  return (Math.max(0, units) * size) / 6;
}

/** Same letter, same spot, same wobble: handwriting that does not shimmer between frames. */
const wobble = (i, code) => (((i * 73 + code * 31) % 17) / 16 - 0.5) * 2;

/**
 * Returns SVG markup. size = cap height; anchor = start | middle | end.
 * With `draw`, letters are written one after another.
 */
export function ink(text, { x = 0, y = 0, size = 40, color = 'currentColor', weight = 0.16, anchor = 'start', draw = 0, delay = 0, cls = '' } = {}) {
  const chars = [...text.toUpperCase()];
  const k = size / 6;
  let cx = x - (anchor === 'middle' ? inkWidth(text, size) / 2 : anchor === 'end' ? inkWidth(text, size) : 0);
  const step = draw && chars.length ? draw / chars.length : 0;
  const letters = chars.map((c, i) => {
    const [w, d] = GLYPHS[c] ?? GLYPHS[' '];
    const j = wobble(i, c.codePointAt(0));
    const place = `translate(${cx.toFixed(1)} ${(y + j * size * 0.018).toFixed(1)}) rotate(${(j * 2.2).toFixed(2)}) scale(${k.toFixed(3)})`;
    cx += (w + GAP) * k;
    if (!d) return '';
    const anim = draw ? ` class="stroke" pathLength="1" style="animation-delay:${Math.round(delay + i * step)}ms;animation-duration:${Math.round(Math.max(90, step * 1.8))}ms"` : '';
    return `<path transform="${place}" d="${d}"${anim}/>`;
  });
  return `<g class="ink ${cls}" fill="none" stroke="${color}" stroke-width="${(weight * 6).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${letters.join('')}</g>`;
}
