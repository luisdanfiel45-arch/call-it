/**
 * Records the demo video from the real build, frame by frame, with a scripted player.
 * usage: node tools/video/record.js <work folder> <out.mp4> [en|es]   (needs macOS, Chrome and swiftc)
 */
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMatch } from '../../src/match.js';
import { makeMatch, ROUND_MS, FINALE_MS } from '../../src/model.js';
import { reaction } from '../../src/match.js';

const [work, out, lang = 'en'] = process.argv.slice(2);
const FPS = 30;
const DT = 1000 / FPS;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const page = readFileSync(new URL('../../dist/call-it.html', import.meta.url), 'utf8');
const frames = join(work, 'frames');
rmSync(work, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
writeFileSync(join(work, 'game.html'), page);

// ---- the scripted player: trusts fresh eyewitnesses, with human reaction time, and can be told to slip ----
function plan(round, slip) {
  const call = round.calls.find((c) => c.kind === 'see' && (!round.canFake || c.at > 2300)) ?? round.calls.at(-1);
  if (slip) return { site: round.calls[0].site, at: round.calls[1].at + 400 };
  return { site: call.site, at: Math.min(ROUND_MS - 200, call.at + 480) };
}
function findSeed(ok) {
  for (let seed = 1; seed < 200000; seed++) {
    if (ok(makeMatch(seed).rounds, seed)) return seed;
  }
  throw new Error('no seed fits the script');
}
const right = (r, slip) => plan(r, slip).site === r.target;
const SLIP = 2; // round 3: the player jumps at the first voice and gets it wrong
/** Plays the scripted match with no screen, to find one that shows Echo and the last chance without cutting. */
function rehearse(seed) {
  const g = createMatch({ seed, players: [{ kind: 'human' }], scoreToBeat: PRIZE });
  const lines = [];
  while (!g.state.done) {
    g.tick(DT);
    const s = g.state;
    if (s.phase === 'offer') g.decide(0, true);
    if (s.phase === 'live') {
      const p = s.finale ? stand(s.finale) : plan(s.match.rounds[s.index], s.index === SLIP);
      if (s.clock >= p.at) g.call(0, p.site);
    }
    const log = s.players[0].log;
    if (log.length > lines.length) lines.push(reaction(log.at(-1), s.players[0].streak));
  }
  return { ...g.state.players[0], lines };
}
/** In the last stand nobody sees anything, so the player goes with the majority. */
function stand(round) {
  const n = [0, 0, 0];
  const heard = round.calls.filter((c) => c.at < FINALE_MS - 900);
  for (const c of heard) n[c.site] += c.kind === 'echo' ? 1.6 : c.kind === 'hear' ? 1.4 : 1;
  return { site: n.indexOf(Math.max(...n)), at: FINALE_MS - 800 };
}
const PRIZE = 8000;
const SOLO_SEED = findSeed((r, seed) => {
  if (!(right(r[0]) && plan(r[0]).at > 2300 && plan(r[0]).at < 3800 && right(r[1]) && !right(r[SLIP], true) && r[3].fake && right(r[3]) && plan(r[3]).at < 4600)) return false;
  const p = rehearse(seed);
  return p.gamble?.correct && p.gamble.before > 5600 && p.lines[SLIP] === 'told' && p.log[0].echo && p.log[1].echo;
});
const DUEL_SEED = findSeed((r) => right(r[0]) && plan(r[0]).at < 3200 && r[0].calls[0].site !== r[0].target && right(r[1]) && plan(r[1]).at < 3600);

// ---- Chrome over its debugging protocol, with a throwaway profile ----
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(work, 'profile')}`, '--no-first-run', '--hide-scrollbars', '--allow-file-access-from-files', '--window-size=1920,1080', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const endpoint = await new Promise((resolve, reject) => {
  let text = '';
  chrome.stderr.on('data', (d) => {
    text += d;
    const m = text.match(/ws:\/\/\S+/);
    if (m) resolve(m[0]);
  });
  setTimeout(() => reject(new Error('Chrome did not start')), 20000);
});
const targets = await (await fetch(`http://${new URL(endpoint).host}/json`)).json();
const ws = new WebSocket(targets.find((x) => x.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const waiting = new Map();
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (!m.id) return;
  const { resolve, reject } = waiting.get(m.id);
  waiting.delete(m.id);
  m.error ? reject(new Error(m.error.message)) : resolve(m.result);
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  waiting.set(++id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const run = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};

// The page runs on a clock we move by hand, so every frame is exact however long it takes to save.
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  let now = 0, raf = [], timers = [], n = 0;
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => (raf.push(cb), raf.length);
  window.setTimeout = (cb, ms = 0) => (timers.push({ id: ++n, at: now + ms, cb }), n);
  window.setInterval = (cb, ms) => (timers.push({ id: ++n, at: now + ms, cb, every: ms }), n);
  window.clearTimeout = window.clearInterval = (id) => { timers = timers.filter((t) => t.id !== id); };
  let next = null, x = 12345; // the first number after __seed is set becomes the match seed; the rest is ordinary noise
  Object.defineProperty(window, '__seed', { set: (v) => { next = v; } });
  Math.random = () => { if (next !== null) { const v = next / 2 ** 32; next = null; return v; } x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32; };
  window.__audioAt = 0;
  const Real = window.OfflineAudioContext;
  window.AudioContext = function () {
    const off = (window.__off ??= new Real(2, 48000 * 200, 48000));
    return new Proxy(off, { get: (o, k) => (k === 'currentTime' ? window.__audioAt : k === 'state' ? 'running' : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) });
  };
  window.__step = (dt, audioAt) => {
    now += dt;
    window.__audioAt = audioAt;
    for (const t of timers.filter((x) => x.at <= now)) { if (t.every) t.at += t.every; else timers = timers.filter((x) => x !== t); t.cb(); }
    const run = raf; raf = []; run.forEach((cb) => cb(now));
    for (const a of document.getAnimations()) { if (a.__from === undefined) { a.pause(); a.__from = now; } a.currentTime = now - a.__from; }
  };
  window.__key = (key) => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
})();` });

const load = async (hash = '') => {
  await send('Page.navigate', { url: `file://${encodeURI(join(work, 'game.html'))}?${Math.random()}${hash}` });
  for (let i = 0; i < 100; i++) {
    if (await run('document.readyState === "complete" && !!window.__step').catch(() => false)) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  await run(`(() => {
    const s = document.createElement('style');
    s.textContent = '#board,#screen{bottom:128px!important} .staff-open{top:calc(100vh - 170px)!important}.home #screen{height:75vh!important} #cap{position:fixed;z-index:99;inset:auto 0 0;height:128px;background:#fff;color:#1d2329;display:grid;place-items:center;text-align:center;font-size:42px;font-weight:600;line-height:1.2;padding:0 60px} dialog{margin-top:70px}';
    document.head.append(s);
    const c = document.createElement('div'); c.id = 'cap'; document.body.append(c);
  })()`);
};
let frame = 0;
let shown = '';
async function shoot(ms, { text, speed = 1, each } = {}) {
  if (text !== undefined) shown = text;
  await run(`document.getElementById('cap').textContent = ${JSON.stringify(shown)}`);
  for (let t = 0; t < ms; t += DT) {
    const steps = Math.max(1, speed);
    for (let s = 0; s < steps; s++) {
      await run(`__step(${DT}, ${speed > 1 ? 9999 : frame / FPS})`);
      const stop = await each?.();
      if (stop) return;
    }
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 93 });
    writeFileSync(join(frames, `${String(frame++).padStart(5, '0')}.jpg`), Buffer.from(data, 'base64'));
  }
}
const key = (k) => run(`__key(${JSON.stringify(k)})`);

/** Plays in the page and in a mirror of the same match, so the script knows where the round is. */
async function play(startKey, seed, players, script, captions, until) {
  await run(`window.__seed = ${seed}`);
  await key(startKey);
  const mirror = createMatch({ seed, players, scoreToBeat: players.length === 1 ? PRIZE : 0, gamble: players.length === 1 });
  const pressed = new Set();
  const each = async () => {
    mirror.tick(DT);
    const s = mirror.state;
    if (s.phase === 'offer' && s.clock >= 5200 && !pressed.has('risk')) {
      pressed.add('risk');
      mirror.decide(0, true);
      await key('1');
    } else if (s.phase === 'live') {
      const moves = s.finale ? [{ player: 0, ...stand(s.finale), k: String(stand(s.finale).site + 1) }] : script(s.match.rounds[s.index], s.index);
      for (const { player, site, at, k } of moves) {
        const tag = `${s.finale ? 'last' : s.index}/${player}`;
        if (s.clock >= at && !pressed.has(tag)) {
          pressed.add(tag);
          mirror.call(player, site);
          await key(k);
        }
      }
    }
    return s.done || until?.(s);
  };
  for (const c of captions) {
    let ended = false;
    await shoot(c.ms ?? 60000, { text: c.text, speed: c.speed, each: async () => (ended = (await each()) || !!c.until?.(mirror.state)) });
    if (mirror.state.done) break;
  }
  return mirror;
}

// ---- storyboard ----
await load();
await run(`localStorage.clear()`);
const demo = [['MIA', 8310, 10], ['TEO', 7420, 9], ['KAI', 6890, 9], ['ANA', 6150, 8]];
await run(`localStorage.setItem('call-it/v1', JSON.stringify({ scores: ${JSON.stringify(demo.map(([name, score, hits]) => ({ name, score, hits, mode: 'solo' })))}.map((s, i) => ({ ...s, at: Date.now() - 60000 * (i + 1) })), pro: null, settings: { lang: '${lang}', sound: true, target: ${PRIZE}, event: 'Demo booth, sample scores', magnet: '#ffc91f' } }))`);
await load();
await shoot(5200, { text: 'Every pro team has a shotcaller: the player who hears five voices and decides.' });
const solo = await play('1', SOLO_SEED, [{ kind: 'human' }], (r, i) => [{ player: 0, ...plan(r, i === SLIP), k: String(plan(r, i === SLIP).site + 1) }], [
  { text: 'Call it gives fans that job. Your team shouts where the enemy is going.', until: (s) => s.index === 0 && s.phase === 'live' && s.clock > 1200 },
  { text: 'Thick marker: they saw it. Thin marker: they are guessing.', until: (s) => s.index === 1 && s.phase === 'live' && s.clock > 300 },
  { text: 'Echo, in blue, studies you. It learns when you decide and speaks just before.', until: (s) => s.index === SLIP && s.phase === 'live' },
  { text: 'Ignore it when it is right, and you will hear about it.', until: (s) => s.index === 3 },
  { text: 'From round 4 the enemy fakes, so early callouts can be bait.', until: (s) => s.index === 3 && s.phase === 'reveal' && s.clock > 1450 },
  { text: 'Twelve rounds, about 75 seconds. Shown here at five times the speed.', speed: 5, until: (s) => s.phase === 'offer' },
  { text: 'About to lose? Risk everything on one last call.', until: (s) => s.finale && s.phase === 'live' },
  { text: 'Win and you turn it around. Miss and it is all gone.', until: (s) => s.done },
]);
await shoot(8200, { text: 'The results show how strong the evidence was each time you called.' });
for (const k of ['l', 'u', 'z']) { await key(k); await shoot(240); }
await key('Enter');
await shoot(3000, { text: 'Sign the board, and it is ready for the next person in line.' });
const keys = [['a', 's', 'd'], ['j', 'k', 'l']];
await play('2', DUEL_SEED, [{ kind: 'human' }, { kind: 'human' }], (r) => {
  const p = plan(r);
  return [{ player: 0, site: r.calls[0].site, at: Math.max(900, p.at - 1300), k: keys[0][r.calls[0].site] }, { player: 1, site: p.site, at: p.at, k: keys[1][p.site] }];
}, [{ text: 'Two people can duel on one keyboard. You see that your rival called, never what.', until: (s) => s.index === 1 && s.phase === 'reveal' && s.clock > 1400 }], (s) => s.index === 1 && s.phase === 'reveal' && s.clock > 1400);
await key('Escape');
await shoot(400);
await run(`document.querySelector('[data-staff]').click()`);
await shoot(4600, { text: 'Staff can record a pro, and visitors play those same rounds against them.' });
// All the sound happens before this point, and leaving the page would lose it.
const wav = await run(`(async () => {
  const seconds = ${frame / FPS};
  const b = await __off.startRendering();
  const n = Math.min(b.length, Math.round(seconds * 48000));
  const [l, r] = [b.getChannelData(0), b.getChannelData(1)];
  let peak = 0.01; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
  const k = Math.min(3, 0.7 / peak) * 32767;
  const v = new DataView(new ArrayBuffer(44 + n * 4));
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, 48000, true); v.setUint32(28, 192000, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, l[i] * k, true); v.setInt16(46 + i * 4, r[i] * k, true); }
  const u = new Uint8Array(v.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
})()`);
await load('#board');
await shoot(4200, { text: 'The leaderboard runs on a second monitor, with no Wi-Fi.' });
await load();
await run(`document.querySelector('.today').style.visibility = 'hidden'`);
await shoot(5000, { text: 'One small file. Nothing to install, no network needed. Call it.' });

ws.close();
chrome.kill();
const heard = Buffer.from(wav, 'base64');
const full = Buffer.concat([heard, Buffer.alloc(Math.max(0, 44 + Math.round((frame / FPS) * 48000) * 4 - heard.length))]);
full.writeUInt32LE(full.length - 8, 4);
full.writeUInt32LE(full.length - 44, 40);
writeFileSync(join(work, 'audio.wav'), full);
const tool = join(work, 'encode');
execFileSync('swiftc', ['-O', fileURLToPath(new URL('./encode.swift', import.meta.url)), '-o', tool], { stdio: 'inherit' });
execFileSync(tool, [frames, join(work, 'audio.wav'), out, String(FPS)], { stdio: 'inherit' });
console.log(`solo seed ${SOLO_SEED}: ${solo.state.players[0].score} points, ${solo.state.players[0].hits}/12`);
if (!existsSync(out)) process.exit(1);
