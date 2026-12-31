import { ink, inkWidth } from './ink.js';
import { SITE_NAMES, fill } from './words.js';
import { ROUND_MS, POINTS_MAX } from './model.js';
import { ECHO_MATE } from './echo.js';

export const INK = '#1d2329';
export const SITE_INK = ['#ee352e', '#2440e6', '#00915a'];
const CHALK = '#ffffff';
const ECHO_INK = '#7df3ff';
const PAUSE = '#5a1fc4'; // cards and missed calls: a colour that belongs to no site
const SIZE = { see: 48, hear: 33, guess: 25, echo: 40 };
const WEIGHT = { see: 0.215, hear: 0.165, guess: 0.13, echo: 0.2 };

const WIDE = {
  w: 1600, h: 900, sites: [267, 800, 1333], siteY: 222, siteR: 118, letter: 132, colW: 470, top: 384, bottom: 628,
  mates: [130, 400, 670, 940, 1462], mateY: 704, mateR: 46, bubble: { right: 1384, middle: 700, width: 330, size: 25, tail: 'side' }, tray: [110, 1490], trayY: 832, trayTop: 784, hud: 26, verdictY: 402,
};
const TALL = {
  w: 900, h: 1500, sites: [150, 450, 750], siteY: 300, siteR: 112, letter: 124, colW: 284, top: 490, bottom: 1060,
  mates: [92, 240, 388, 536, 780], mateY: 1118, mateR: 52, bubble: { right: 870, middle: 1240, width: 560, size: 32, tail: 'up' }, tray: [80, 820], trayY: 1385, trayTop: 1300, hud: 60, verdictY: 660,
};

const loop = (cx, cy, r, turn = 0) => {
  // An ellipse a hand would draw: it overshoots and never quite closes.
  const pt = (deg, k) => {
    const a = ((deg + turn) * Math.PI) / 180;
    return `${(cx + Math.cos(a) * r * k * 1.12).toFixed(1)} ${(cy + Math.sin(a) * r * k).toFixed(1)}`;
  };
  const n = 9;
  let d = `M${pt(-100, 1.02)}`;
  for (let i = 1; i <= n; i++) {
    const to = -100 + (385 / n) * i;
    const mid = to - 385 / n / 2;
    d += `Q${pt(mid, 1.062 + (i / n) * 0.03)} ${pt(to, 1.0 + (i / n) * 0.05)}`;
  }
  return d;
};

const face = (r, { dark = false, echo = false } = {}) => {
  const body = dark ? INK : echo ? ECHO_INK : 'var(--magnet)';
  const line = dark ? '#f3f6f7' : INK;
  const brow = dark ? `<path d="M${-r * 0.52} ${-r * 0.42}L${-r * 0.12} ${-r * 0.2}M${r * 0.52} ${-r * 0.42}L${r * 0.12} ${-r * 0.2}" stroke="${line}" stroke-width="${r * 0.13}" stroke-linecap="round"/>` : '';
  // Echo is the one with the hair. The others wear theirs flat under the headset.
  const hair = echo ? `<path d="M${-r * 0.62} ${-r * 0.74}L${-r * 0.5} ${-r * 1.42}L${-r * 0.16} ${-r * 0.98}L${r * 0.08} ${-r * 1.6}L${r * 0.3} ${-r * 0.96}L${r * 0.66} ${-r * 1.34}L${r * 0.66} ${-r * 0.7}Z" fill="${ECHO_INK}" stroke="var(--gear)" stroke-width="${r * 0.11}" stroke-linejoin="round"/>` : '';
  const headset = dark ? '' : `<path d="M${-r * 0.98} ${-r * 0.02}A${r} ${r * 1.02} 0 0 1 ${r * 0.98} ${-r * 0.02}" fill="none" stroke="var(--gear)" stroke-width="${r * 0.17}"/>
    <rect x="${-r * 1.2}" y="${-r * 0.22}" width="${r * 0.36}" height="${r * 0.62}" rx="${r * 0.15}" fill="var(--gear)"/><rect x="${r * 0.84}" y="${-r * 0.22}" width="${r * 0.36}" height="${r * 0.62}" rx="${r * 0.15}" fill="var(--gear)"/>
    <path d="M${-r * 1.02} ${r * 0.34}Q${-r * 0.92} ${r * 0.78} ${-r * 0.44} ${r * 0.66}" fill="none" stroke="var(--gear)" stroke-width="${r * 0.1}" stroke-linecap="round"/>`;
  return `<circle r="${r}" cy="${r * 0.14}" fill="#1d2329" opacity=".3"/>${hair}<circle r="${r}" fill="${body}"/>${headset}${brow}
    <circle cx="${-r * 0.32}" cy="${-r * 0.06}" r="${r * 0.11}" fill="${line}"/><circle cx="${r * 0.32}" cy="${-r * 0.06}" r="${r * 0.11}" fill="${line}"/>
    <ellipse class="mouth" cy="${r * 0.42}" rx="${r * 0.24}" ry="${r * 0.07}" fill="${line}"/>`;
};

/** Marker strokes flying out from behind a good score. */
const burst = (x, y, r) => `<g class="burst" style="transform-origin:${x}px ${y}px" stroke="${CHALK}" stroke-width="9" stroke-linecap="round">${[-38, -19, 0, 19, 161, 180, 199, 218].map((deg) => {
  // Only to the sides: above are the sites and below is the verdict.
  const a = (deg * Math.PI) / 180;
  const [c, s] = [Math.cos(a) * 1.7, Math.sin(a) * 1.05];
  return `<path d="M${(x + c * r).toFixed(0)} ${(y + s * r).toFixed(0)}L${(x + c * r * 1.26).toFixed(0)} ${(y + s * r * 1.26).toFixed(0)}"/>`;
}).join('')}</g>`;

/** Tells a player their call landed without showing the rival which site it was. */
const tick = (x, y) => `<path d="M${x} ${y + 18}L${x + 12} ${y + 32}L${x + 38} ${y - 4}" fill="none" stroke="var(--magnet)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Draws the board and keeps it in step with the match. Knows nothing about rules or keys. */
export function createBoard(root, { onSite, words }) {
  root.innerHTML = '<svg class="base" xmlns="http://www.w3.org/2000/svg"></svg><svg class="marks" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"></svg><div class="eraser-sweep" aria-hidden="true"></div>';
  const base = root.querySelector('.base');
  const marks = root.querySelector('.marks');
  const sweep = root.querySelector('.eraser-sweep');
  let L = WIDE;
  let stack = [];
  let el = {};

  const add = (markup, to = marks) => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.innerHTML = markup;
    to.append(g);
    return g;
  };

  function layout() {
    L = innerWidth / innerHeight < 0.95 ? TALL : WIDE;
    for (const svg of [base, marks]) svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
    const [x0, x1] = L.tray;
    // Panels run far past the drawing area, so colour reaches the edges on any screen shape.
    const far = 4000;
    const third = L.w / 3;
    const span = (i) => [i === 0 ? -far : third * i, i === 2 ? L.w + far : third * (i + 1)];
    base.innerHTML = `
      ${L.sites.map((_, i) => `<rect class="panel" x="${span(i)[0]}" y="${-far}" width="${span(i)[1] - span(i)[0] + 1}" height="${far + L.trayTop}" fill="${SITE_INK[i]}"/>`).join('')}
      <rect class="flood" x="${-far}" y="${-far}" width="${far * 2 + L.w}" height="${far + L.trayTop}"/>
      <rect x="${-far}" y="${L.trayTop}" width="${far * 2 + L.w}" height="${far}" fill="${INK}"/>
      ${L.sites.map((x, i) => `<g class="site" data-site="${i}" role="button" tabindex="0" aria-label="${SITE_NAMES[i]}">
        <rect x="${third * i + 8}" y="${L.hud + 56}" width="${third - 16}" height="${L.trayTop - L.hud - 66}" rx="26" class="hit"/>
        <path d="${loop(x, L.siteY, L.siteR, i * 40)}" fill="none" stroke="${CHALK}" stroke-width="11" stroke-linecap="round" class="ring"/>
        ${ink(SITE_NAMES[i], { x, y: L.siteY - L.letter / 2, size: L.letter, color: CHALK, weight: 0.19, anchor: 'middle' })}
      </g>`).join('')}
      <g class="mates">${L.mates.map((x, i) => `<g transform="translate(${x} ${L.mateY})"><g class="mate">${face(L.mateR, { echo: i === ECHO_MATE })}</g></g>`).join('')}</g>
      <g class="tray">
        <line x1="${x0}" x2="${x1}" y1="${L.trayY}" y2="${L.trayY}" class="gone"/>
        <line x1="${x0}" x2="${x1}" y1="${L.trayY}" y2="${L.trayY}" class="left"/>
        <g class="rubber"><rect x="-78" y="-34" width="156" height="68" rx="10" fill="#fff"/><rect x="-78" y="20" width="156" height="14" rx="6" fill="#aeb9c0"/><text y="9" text-anchor="middle">1000</text></g>
      </g>
      <g class="hud"></g>`;
    el = {
      sites: [...base.querySelectorAll('.site')],
      mates: [...base.querySelectorAll('.mate')],
      left: base.querySelector('.tray .left'),
      rubber: base.querySelector('.rubber'),
      worth: base.querySelector('.rubber text'),
      hud: base.querySelector('.hud'),
      flood: base.querySelector('.flood'),
    };
    setTime(0, POINTS_MAX);
  }

  base.addEventListener('pointerdown', (e) => {
    const site = e.target.closest?.('.site');
    if (site) onSite(Number(site.dataset.site));
  });
  base.addEventListener('keydown', (e) => {
    const site = e.target.closest?.('.site');
    if (site && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onSite(Number(site.dataset.site));
    }
  });

  function setTime(clock, worth, length = ROUND_MS) {
    const [x0, x1] = L.tray;
    const x = x1 - (x1 - x0 - 90) * Math.min(1, clock / length);
    el.left.setAttribute('x2', x.toFixed(1));
    el.rubber.setAttribute('transform', `translate(${x.toFixed(1)} ${L.trayY})`);
    const label = String(worth);
    if (el.worth.textContent !== label) el.worth.textContent = label;
  }

  function hud(parts) {
    el.hud.innerHTML = parts
      .map(({ text, side, small, called }) => {
        const x = side === 'left' ? 60 : side === 'right' ? L.w - 60 : L.w / 2;
        return ink(text, { x, y: L.hud + (small ? 4 : 0), size: small ? 26 : 38, color: CHALK, weight: 0.16, anchor: side === 'left' ? 'start' : side === 'right' ? 'end' : 'middle' }) + (called ? tick(side === 'left' ? x + inkWidth(text, 38) + 24 : x - inkWidth(text, 38) - 60, L.hud) : '');
      })
      .join('');
  }

  const restart = (node, cls) => {
    node.classList.remove(cls);
    void node.getBoundingClientRect();
    node.classList.add(cls);
  };

  function wipe(keep = null) {
    if (marks.childElementCount) {
      restart(marks, 'wiping');
      restart(sweep, 'go');
      const old = [...marks.children];
      setTimeout(() => {
        old.forEach((n) => n.remove());
        marks.classList.remove('wiping', 'settled');
      }, 330);
    }
    stack = [[], [], []];
    el.sites.forEach((s) => s.classList.remove('hot', 'cold', 'picked'));
    flood(keep);
  }

  /** Covers all three panels with one colour. That is the moment people see from across the hall. */
  function flood(color) {
    el.flood.classList.toggle('on', !!color);
    if (color) el.flood.setAttribute('fill', color);
  }

  function callout({ site, kind, mate, line }) {
    const w = words();
    const text = fill(w[kind][line % w[kind].length], { S: SITE_NAMES[site] });
    let size = SIZE[kind] * (L === TALL ? 1.02 : 1);
    size *= Math.min(1, (L.colW - 20) / inkWidth(text, size));
    const col = stack[site];
    const last = col.at(-1);
    let y = last ? last.y + last.size + 17 : L.top;
    if (y + size > L.bottom) {
      // Column full: the oldest line gets rubbed out and everything moves up.
      const gone = col.shift();
      const lift = (col[0]?.y ?? L.top) - L.top;
      gone.g.classList.add('rubbed');
      col.forEach((c) => {
        c.y -= lift;
        c.g.style.transform = `translateY(${c.y - c.born}px)`;
      });
      y -= lift;
    }
    const x = L.sites[site];
    const wide = inkWidth(text, size);
    const color = kind === 'echo' ? ECHO_INK : CHALK;
    const under = kind === 'see' ? `<path d="M${x - wide / 2} ${y + size + 10}Q${x} ${y + size + 4} ${x + wide / 2} ${y + size + 9}" fill="none" stroke="${CHALK}" stroke-width="7" stroke-linecap="round"/>` : '';
    const mx = L.mates[mate];
    const g = add(`<path class="voice" pathLength="1" d="M${mx} ${L.mateY - L.mateR - 6}Q${(mx + x) / 2 + 20} ${(L.mateY + y) / 2} ${x} ${y + size + 14}" stroke="${color}"/>
      <g class="line ${kind}">${ink(text, { x, y, size, color, weight: WEIGHT[kind], anchor: 'middle' })}${under}</g>`);
    col.push({ g, y, size, born: y });
    restart(el.mates[mate], kind === 'see' || kind === 'echo' ? 'shout' : 'talk');
  }

  /** On the home screen one magnet speaks at a time, right above its head. */
  function chat({ site, kind, mate, line }) {
    const w = words();
    const text = fill(w[kind][line % w[kind].length], { S: SITE_NAMES[site] });
    const size = SIZE[kind] * 0.95;
    const half = inkWidth(text, size) / 2;
    const x = Math.min(L.w - 50 - half, Math.max(50 + half, L.mates[mate]));
    marks.replaceChildren();
    add(ink(text, { x, y: L.mateY - L.mateR - size - (kind === 'echo' ? 48 : 30), size, color: kind === 'echo' ? ECHO_INK : CHALK, weight: WEIGHT[kind], anchor: 'middle', draw: 220 }));
    restart(el.mates[mate], kind === 'see' ? 'shout' : 'talk');
  }

  /** Echo's reactions, in a speech bubble next to its head so they never cover a callout. */
  function say(text) {
    marks.querySelector('.bubble')?.remove();
    const B = L.bubble;
    const lines = [];
    for (const word of text.split(' ')) {
      const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
      if (lines.length && inkWidth(longer, B.size) <= B.width - 44) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    const step = B.size + 13;
    const w = Math.max(...lines.map((l) => inkWidth(l, B.size))) + 44;
    const h = lines.length * step + 23;
    const [x, y] = [B.right - w, B.middle - h / 2];
    const ex = L.mates[ECHO_MATE];
    const tail = B.tail === 'side' ? `M${B.right - 4} ${L.mateY - 14}L${ex - L.mateR * 1.32} ${L.mateY + 4}L${B.right - 4} ${L.mateY + 18}Z` : `M${ex - 20} ${y + 3}L${ex} ${L.mateY + L.mateR + 14}L${ex + 20} ${y + 3}Z`;
    const g = add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="20" fill="#fff"/><path d="${tail}" fill="#fff"/>${lines.map((l, i) => ink(l, { x: x + w / 2, y: y + 18 + i * step, size: B.size, color: INK, weight: 0.19, anchor: 'middle' })).join('')}`);
    g.classList.add('bubble');
    g.style.transformOrigin = `${ex}px ${L.mateY}px`;
    restart(el.mates[ECHO_MATE], 'shout');
  }

  function picked(site, second = false) {
    el.sites[site].classList.add('picked');
    add(`<path class="stroke pick" pathLength="1" d="${loop(L.sites[site], L.siteY, L.siteR + (second ? 32 : 17), second ? 150 : 20)}" fill="none" stroke="${second ? INK : 'var(--magnet)'}" stroke-width="${second ? 11 : 15}" stroke-linecap="round"/>`);
  }

  function reveal(round, verdicts, note) {
    marks.classList.add('settled');
    flood(verdicts.some((v) => v.good) ? SITE_INK[round.target] : PAUSE);
    el.sites.forEach((s, i) => s.classList.add(i === round.target ? 'hot' : 'cold'));
    const tx = L.sites[round.target];
    const dx = round.fake ? L.sites[round.decoy] : null;
    const from = round.fake ? dx : L.w / 2;
    const r = L.mateR * 0.8;
    const spots = [[-78, 74], [-40, 96], [2, 104], [44, 96], [82, 72]];
    add(spots.map(([sx, sy], i) => `<g class="enemy ${round.fake ? 'via' : ''}" style="--fx:${(from - tx).toFixed(0)}px;--fy:${(-L.siteY - 60).toFixed(0)}px;--d:${i * 35}ms;transform-origin:${tx + sx}px ${L.siteY + sy}px">
      <g transform="translate(${tx + sx} ${L.siteY + sy})">${face(r, { dark: true })}</g></g>`).join(''));
    if (round.fake) {
      const mid = (dx + tx) / 2;
      const lift = L.siteY + L.siteR + 48;
      add(`<path class="stroke slow" pathLength="1" d="M${dx} ${L.siteY + L.siteR + 26}Q${mid} ${lift} ${tx + (dx < tx ? -96 : 96)} ${L.siteY + L.siteR + 30}" fill="none" stroke="${CHALK}" stroke-width="8" stroke-linecap="round"/>`);
    }
    verdicts.forEach(({ text, points, good, x }) => {
      const cx = x === undefined ? L.w / 2 : x * L.w;
      const color = good ? 'var(--magnet)' : CHALK;
      const big = verdicts.length > 1 ? 92 : 122;
      if (good) add(burst(cx, L.verdictY + big / 2, big * 1.55));
      const maxW = verdicts.length > 1 ? L.w * 0.44 : L.w * 0.86;
      const small = Math.min(46, (46 * maxW) / inkWidth(text, 46));
      add(ink(points, { x: cx, y: L.verdictY, size: big, color, weight: 0.23, anchor: 'middle', draw: 200 }) + ink(text, { x: cx, y: L.verdictY + big + 32, size: small, color: CHALK, weight: 0.18, anchor: 'middle', draw: 240, delay: 60 }));
    });
    if (note) add(ink(note, { x: L.w / 2, y: L.verdictY + 212, size: 34, color: CHALK, weight: 0.18, anchor: 'middle', draw: 260, delay: 220 }));
  }

  function card(lines, { delay = 260, color = PAUSE } = {}) {
    // Written after the wipe so the eraser never eats fresh ink.
    let y = L.verdictY;
    flood(color);
    for (const { text, size, plain } of lines) {
      if (plain) {
        add(`<foreignObject x="${L.w * 0.08}" y="${y}" width="${L.w * 0.84}" height="150"><p xmlns="http://www.w3.org/1999/xhtml" class="card-text">${text}</p></foreignObject>`).style.animationDelay = `${delay}ms`;
        y += 120;
        continue;
      }
      const s = Math.min(size, (size * L.w * 0.88) / inkWidth(text, size));
      add(ink(text, { x: L.w / 2, y, size: s, color: 'var(--magnet)', weight: 0.21, anchor: 'middle', draw: 260, delay }));
      y += s + 40;
    }
  }

  layout();
  return {
    layout,
    setTime,
    hud,
    wipe,
    callout,
    chat,
    say,
    /** Lights out for the all-or-nothing round. */
    dark: (on) => root.classList.toggle('dark', on),
    picked,
    reveal,
    card,
    clear: () => {
      root.classList.remove('dark');
      marks.innerHTML = '';
      stack = [[], [], []];
      el.sites.forEach((s) => s.classList.remove('hot', 'cold', 'picked'));
      marks.classList.remove('settled');
      el.hud.innerHTML = '';
      flood(null);
      setTime(0, POINTS_MAX);
    },
  };
}
