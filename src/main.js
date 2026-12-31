import {createMatch, profile, reaction} from './match.js';
import {coachAnswer, FINALE_GAIN, FINALE_MS, FIRST_FAKE_ROUND, makeMatch, ROUND_MS, ROUNDS} from './model.js';
import {echoRng, withEcho} from './echo.js';
import {makeRng} from './rng.js';
import {createBoard} from './board.js';
import {createStore, isBlocked} from './store.js';
import {createSound} from './sound.js';
import {ink, inkWidth} from './ink.js';
import {fill, WORDS} from './words.js';

/** @type {(sel: string, from?: ParentNode) => HTMLElement | null} */
const $ = (sel, from = document) => from.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');
const IDLE_MS = 30000;
const DARK = '#1d2329';
const PAR = 7000; // score to beat in solo when there is no prize score and nobody has signed today

const safeStorage = (() => {
  try {
    localStorage.setItem('call-it/probe', '1');
    localStorage.removeItem('call-it/probe');
    return localStorage;
  } catch {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  }
})();
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('call-it') : null;
// Until staff choose a language, the game speaks the browser's.
const store = createStore({ storage: safeStorage, channel, lang: /^es\b/i.test(navigator.language) ? 'es' : 'en' });
const t = () => WORDS[store.settings().lang] ?? WORDS.en;
const sound = createSound(() => store.settings().sound);

/** One line of marker lettering as its own SVG, sized by CSS height. */
function written(text, { color = 'currentColor', draw = 0, weight = 0.17, label = true, cls = '' } = {}) {
  const w = inkWidth(text, 60) + 24;
  return `<svg class="written ${cls}" viewBox="-12 -26 ${w.toFixed(0)} 104" style="aspect-ratio:${(w / 104).toFixed(3)}" ${label ? `role="img" aria-label="${esc(text)}"` : 'aria-hidden="true"'}>${ink(text, { size: 60, color, weight, draw })}</svg>`;
}

function scoreRows(limit, fresh) {
  const rows = store.today().slice(0, limit);
  if (!rows.length) return `<p class="empty">${t().empty}</p>`;
  return `<ol class="scores">${rows.map((s, i) => `<li class="${fresh && s.at === fresh.at ? 'fresh' : ''}"><span class="place">${i + 1}</span>${written(s.name, { cls: 'who', color: fresh && s.at === fresh.at ? 'var(--magnet)' : 'currentColor', draw: fresh && s.at === fresh.at ? 500 : 0 })}<span class="pts">${number(s.score)}</span></li>`).join('')}</ol>`;
}

if (location.hash === '#board') startLeaderboardWindow();
else startGame();

function startLeaderboardWindow() {
  document.body.className = 'leaderboard';
  let newest = Math.max(0, ...store.all().map((s) => s.at));
  const show = () => {
    const last = store.today().reduce((a, b) => (!a || b.at > a.at ? b : a), null);
    const fresh = last && last.at > newest ? last : null;
    if (last) newest = Math.max(newest, last.at);
    const { target, event } = store.settings();
    document.documentElement.lang = store.settings().lang;
    $('#screen').innerHTML = `<section class="wall">${event ? `<p class="event">${esc(event)}</p>` : ''}${written(t().board, { cls: 'wall-title' })}${scoreRows(10, fresh)}${target ? `<p class="target">${fill(t().toBeat, { N: number(target) })}</p>` : ''}</section>`;
  };
  store.onChange(show);
  addEventListener('storage', () => store.refresh()); // also works where BroadcastChannel does not
  setInterval(show, 60000); // rolls over to an empty board at midnight
  show();
}

function startGame() {
  const screen = $('#screen');
  const board = createBoard($('#board'), { words: t, onSite: (site) => press(0, site, true) });
  let game = null;
  let mode = null;
  let view = 'home';
  let recording = null;
  let idleAt = performance.now() + IDLE_MS;
  let chatter = null;

  const paint = () => document.documentElement.style.setProperty('--magnet', store.settings().magnet);

  const prizeLine = () => {
    const { target } = store.settings();
    return target ? `<p class="target">${fill(t().toBeat, { N: number(target) })}</p>` : '';
  };

  // ---------- home ----------
  function home(fresh = null) {
    view = 'home';
    game = null;
    recording = null;
    board.clear();
    document.body.className = 'home';
    document.documentElement.lang = store.settings().lang;
    const w = t();
    const pro = store.pro();
    const { event } = store.settings();
    paint();
    screen.innerHTML = `
      <section class="intro">
        ${event ? `<p class="event">${esc(event)}</p>` : ''}
        <h1>${written('CALL IT', { draw: 700, weight: 0.27, cls: 'title' })}</h1>
        <p class="pitch">${w.pitch}</p>
        <p class="how">${w.how}</p>
        <div class="choices">
          <button data-mode="solo" class="main"><kbd>1</kbd>${w.solo}</button>
          <button data-mode="duel"><kbd>2</kbd>${w.duel}</button>
          <button data-mode="rival"><kbd>3</kbd>${pro ? esc(fill(w.pro, { N: pro.name })) : w.coach}</button>
        </div>
      </section>
      <section class="today"><h2>${w.board}</h2>${scoreRows(5, fresh)}${prizeLine()}</section>
      <button class="staff-open" data-staff>${w.staffButton}</button>`;
    const seed = Date.now() >>> 0;
    const whim = makeRng(echoRng(seed));
    const lines = makeMatch(seed).rounds.flatMap((r) => withEcho(r, [], whim, { length: ROUND_MS }).calls);
    let c = 0;
    clearInterval(chatter);
    // The magnets keep arguing while nobody plays: the premise is visible from the queue.
    chatter = setInterval(() => !document.hidden && board.chat(lines[c++ % lines.length]), 1500);
  }

  // ---------- match ----------
  function start(nextMode, seed = (Math.random() * 2 ** 32) >>> 0) {
    clearInterval(chatter);
    mode = nextMode;
    const pro = store.pro();
    const rival = mode === 'rival';
    if (rival && pro) seed = pro.seed;
    const players = [{ kind: 'human' }];
    if (mode === 'duel') players.push({ kind: 'human' });
    if (rival) players.push(pro ? { kind: 'ghost', answers: pro.answers } : { kind: 'coach' });
    game = createMatch({ seed, players, scoreToBeat: toBeat(), gamble: !recording });
    board.clear();
    showMatch();
    sound.wake();
  }

  /** What a solo player has to reach not to be "losing": the prize score, today's best, or a fair default. */
  const toBeat = () => store.settings().target || store.today()[0]?.score || PAR;

  function showMatch() {
    view = 'match';
    document.body.className = 'match';
    screen.innerHTML = `<p class="keys">${recording ? esc(fill(t().recording, { N: recording })) : mode === 'duel' ? t().keysDuel : t().keysSolo}</p>`;
  }

  function offer(player) {
    const w = t();
    const p = game.state.players[player];
    const duel = game.state.players.length > 1;
    const keys = mode !== 'duel' ? ['1', '2'] : player === 0 ? ['A', 'D'] : ['J', 'L'];
    view = 'offer';
    document.body.className = 'offer';
    screen.innerHTML = `${written(w.allIn, { cls: 'headline', draw: 400, weight: 0.22 })}
      <p class="stake">${esc(duel ? fill(w.allInDuel, { P: names()[player] }) : fill(w.allInSolo, { N: number(toBeat()), B: number(p.score), W: number(Math.round((p.score * FINALE_GAIN) / 10) * 10) }))}</p>
      <div class="choices"><button class="main" data-risk="1"><kbd>${keys[0]}</kbd>${w.allInYes}</button><button data-risk="0"><kbd>${keys[1]}</kbd>${w.allInNo}</button></div>
      <div class="fuse" aria-hidden="true"><i></i></div>`;
    sound.heart();
  }
  const risk = (yes) => view === 'offer' && game.decide(game.state.gambler, yes);

  const names = () => (mode === 'duel' ? [t().left, t().right] : [t().you, store.pro()?.name ?? t().coachName]);

  function drawHud() {
    const s = game.state;
    const w = t();
    const label = s.finale ? w.allInCard : s.index === ROUNDS - 1 ? w.last : fill(w.round, { N: `${s.index + 1}/${ROUNDS}` });
    if (s.players.length === 1) {
      board.hud([{ text: label, side: 'left', small: true }, { text: number(s.players[0].score), side: 'right' }]);
      return;
    }
    const n = names();
    const line = (p, i) => `${n[i]} ${number(p.score)}`;
    const called = s.phase === 'live';
    board.hud([{ text: line(s.players[0], 0), side: 'left', called: called && !!s.players[0].answer }, { text: label, side: 'middle', small: true }, { text: line(s.players[1], 1), side: 'right', called: called && !!s.players[1].answer }]);
  }

  function handle(event) {
    const w = t();
    const s = game.state;
    if (event.type === 'round') {
      board.wipe();
      board.setTime(0, 1000);
      drawHud();
      if (event.round.index > 0) sound.wipe();
      if (event.round.index === 0) board.card([{ text: w.ready, size: 92 }, { text: w.echoIntro, plain: true }]);
      else if (event.round.index === FIRST_FAKE_ROUND) board.card([{ text: w.fakes, size: 84 }, { text: w.fakesHow, plain: true }]);
    } else if (event.type === 'live') {
      if (event.round.finale) board.wipe(DARK);
      else if (event.round.index === 0 || event.round.index === FIRST_FAKE_ROUND) board.wipe();
    } else if (event.type === 'callout') {
      board.callout(event.call);
      sound.callout(event.call.site, event.call.kind);
      if (s.finale) sound.heart();
    } else if (event.type === 'nudge') {
      board.say(w.says.wake);
    } else if (event.type === 'offer') {
      offer(event.player);
    } else if (event.type === 'finale') {
      showMatch();
      board.wipe();
      board.dark(true);
      board.setTime(0, number(s.players[event.player].score));
      drawHud();
      board.card([{ text: w.allInCard, size: 104 }, { text: w.allInHow, plain: true }], { color: DARK });
      board.say(w.says.go);
      sound.heart();
    } else if (event.type === 'gambled') {
      board.dark(false);
      if (event.answer && s.players.length > 1) board.picked(event.answer.site, event.player === 1);
      board.reveal(event.round, [{ text: event.correct ? w.comeback : w.ruined, points: number(event.after), good: event.correct }], null);
      const heard = event.round.echo;
      board.say(event.correct ? w.says.go : !event.answer ? w.says.wake : heard.site === event.round.target && heard.at < event.answer.at ? w.says.told : w.says.why);
      drawHud();
      if (event.correct) sound.good(1000);
      else sound.bad();
    } else if (event.type === 'called') {
      if (s.players[event.player].kind === 'human') sound.call();
      if (s.players.length === 1) board.picked(event.site);
      else drawHud();
    } else if (event.type === 'reveal') {
      if (s.players.length > 1) s.players.forEach((p, i) => p.answer && board.picked(p.answer.site, i === 1));
      const verdict = (p) => {
        const last = p.log.at(-1);
        return {
          text: last.correct ? (last.bonus ? fill(w.streak, { N: last.bonus }) : w.nailed) : last.answer ? w.wrong : w.froze,
          points: last.correct ? `+${last.points}` : '0',
          good: last.correct,
          site: last.target,
        };
      };
      const verdicts = s.players.map(verdict);
      if (verdicts.length === 2) {
        verdicts[0].x = 0.25;
        verdicts[1].x = 0.75;
      }
      board.reveal(event.round, verdicts, event.round.fake ? w.faked : null);
      drawHud();
      const mine = s.players[0].log.at(-1);
      const line = reaction(mine, s.players[0].streak);
      if (line && s.players.length === 1) board.say(w.says[line]);
      const anyone = s.players.some((p) => p.kind === 'human' && p.log.at(-1).correct);
      if (anyone) sound.good(mine.points || 600);
      else sound.bad();
    } else if (event.type === 'over') finish();
  }

  function press(player, site, pointer = false) {
    if (view !== 'match' || !game) return;
    if (pointer && mode === 'duel') return; // one mouse cannot fairly serve two players
    game.call(player, site);
  }

  // ---------- results ----------
  function timeline(log) {
    const { rounds } = game.state.match;
    const W = 720;
    const H = 168;
    const step = (W - 40) / ROUNDS;
    const y = (at) => 14 + (at / ROUND_MS) * (H - 44);
    const marks = log.map((l, i) => {
      const x = 40 + step * (i + 0.5);
      const c = Math.min(ROUND_MS, coachAnswer(rounds[i]).at);
      const coach = `<line x1="${x - 17}" x2="${x + 17}" y1="${y(c)}" y2="${y(c)}" stroke="#8fa0ff" stroke-width="6" stroke-linecap="round"/>`;
      let you = '';
      if (l.answer) {
        const yy = y(l.answer.at);
        you = l.correct
          ? `<circle cx="${x}" cy="${yy}" r="10" fill="#fff"/>`
          : `<path d="M${x - 8} ${yy - 8}L${x + 8} ${yy + 8}M${x + 8} ${yy - 8}L${x - 8} ${yy + 8}" stroke="var(--magnet)" stroke-width="6" stroke-linecap="round"/>`;
      }
      return `<line x1="${x}" x2="${x}" y1="14" y2="${H - 30}" stroke="#ffffff40" stroke-width="2"/>${coach}${you}<text x="${x}" y="${H - 6}" text-anchor="middle">${i + 1}</text>`;
    });
    return `<figure><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t().chart}"><text x="30" y="20" text-anchor="end">0 s</text><text x="30" y="${H - 30}" text-anchor="end">6 s</text>${marks.join('')}</svg>
      <figcaption>${t().chart}. <span class="key you"></span>${t().chartYou} <span class="key coach"></span>${t().chartCoach}</figcaption></figure>`;
  }

  function finish() {
    view = 'result';
    sound.over();
    const w = t();
    const players = game.state.players;
    const [me, other] = players;
    if (recording) {
      store.setPro({ name: recording, seed: game.state.seed, answers: me.log.map((l) => l.answer), score: me.score });
      const name = recording;
      recording = null;
      document.body.className = 'result';
      screen.innerHTML = `<section class="sheet">${written(fill(w.recorded, { N: name }), { cls: 'headline', draw: 500 })}<p class="big">${number(me.score)}</p><div class="choices"><button data-home class="main">${w.next}</button></div></section>`;
      return;
    }
    const read = profile(me.log);
    const [style, line] = w.styles[read.style];
    const n = names();
    let headline = style;
    let gambleLine = '';
    if (other) {
      const won = me.score > other.score;
      if (me.score === other.score) headline = w.tie;
      else if (mode === 'duel') headline = fill(w.wonDuel, { N: won ? n[0] : n[1] });
      else headline = fill(won ? w.beat : w.lost, { N: n[1] });
    }
    const gambler = players.find((p) => p.gamble);
    if (gambler && (gambler === me || mode === 'duel')) {
      const { correct, before, after } = gambler.gamble;
      if (!other) headline = correct ? w.comeback : w.ruined;
      gambleLine = fill(correct ? w.gambleWon : w.gambleLost, { B: number(before), W: number(after) });
    }
    const best = mode === 'duel' && other.score > me.score ? other : me;
    const { target } = store.settings();
    const rank = store.rankOf(best.score);
    const details = gambleLine ? [gambleLine] : [];
    if (mode !== 'duel') {
      details.push(other ? `${style.charAt(0) + style.slice(1).toLowerCase()}: ${line}` : line);
      if (read.sure !== null) details.push(fill(w.sure, { P: Math.round(read.sure * 100) }));
      if (read.faked) details.push(fill(w.fakesRead, { R: read.read, F: read.faked }));
      if (read.echo.told) details.push(fill(w.echoRead, { A: (read.echo.timing / 1000).toFixed(1), R: read.echo.truths, T: read.echo.told, F: read.echo.followed }));
    }
    document.body.className = 'result';
    screen.innerHTML = `
      <section class="sheet">
        ${written(headline, { cls: 'headline', draw: 500, color: 'var(--magnet)' })}
        <div class="totals">${players.map((p, i) => `<div><p class="big">${number(p.score)}</p><p>${players.length > 1 ? `${esc(n[i])}, ` : ''}${fill(w.hits, { N: p.hits, T: ROUNDS })}</p></div>`).join('')}</div>
        ${details.length ? `<p class="read">${details.join(' ')}</p>` : ''}
        ${mode !== 'duel' ? timeline(me.log) : ''}
        ${target && best.score >= target ? `<p class="prize">${w.prize}</p>` : ''}
      </section>
      ${best.score ? `<form class="sign">
        <p>${fill(w.initials, { R: rank })}</p>
        <div class="letters">${[0, 1, 2].map((i) => `<div class="slot"><button type="button" data-turn="${i},1" tabindex="-1" aria-label="+">&#9650;</button><output></output><button type="button" data-turn="${i},-1" tabindex="-1" aria-label="-">&#9660;</button></div>`).join('')}</div>
        <p class="warn" role="status"></p>
        <div class="choices"><button class="main">${w.sign}</button><button type="button" data-again>${w.again}</button><button type="button" data-home>${w.next}</button></div>
      </form>` : `<div class="sign"><p>${w.ruined}</p><div class="choices"><button class="main" data-again>${w.again}</button><button data-home>${w.next}</button></div></div>`}`;
    signing = null; // a score of zero cannot sign, and must not sign for an earlier player
    if (!best.score) return;
    signing = { letters: ['A', 'A', 'A'], at: 0, best, ready: performance.now() + 700 };
    drawLetters();
  }

  let signing = null;
  function drawLetters() {
    document.querySelectorAll('.slot').forEach((slot, i) => {
      slot.classList.toggle('on', i === signing.at);
      $('output', slot).innerHTML = written(signing.letters[i]);
    });
  }
  function turn(i, by) {
    signing.at = i;
    const code = signing.letters[i].charCodeAt(0) - 65;
    signing.letters[i] = String.fromCharCode(65 + ((code + by + 26) % 26));
    sound.key();
    drawLetters();
  }
  function sign() {
    if (!signing || performance.now() < signing.ready) return;
    const name = signing.letters.join('');
    if (isBlocked(name)) {
      $('.warn').textContent = t().blocked;
      return;
    }
    const row = store.add({ name, score: signing.best.score, hits: signing.best.hits, mode: mode === 'rival' ? 'rival' : mode });
    signing = null;
    home(row);
  }

  // ---------- staff ----------
  const dialog = $('#staff');
  function staff() {
    const w = t();
    const s = store.settings();
    const pro = store.pro();
    dialog.innerHTML = `<form method="dialog"><h2>${w.staff}</h2>
      <label>${w.event}<input name="event" maxlength="40" autocomplete="off" value="${esc(s.event)}"></label>
      <label class="check"><input name="magnet" type="color" value="${s.magnet}">${w.magnet}</label>
      <label>${w.target}<input name="target" type="number" min="0" max="20000" step="100" value="${s.target}"></label>
      <label>${w.language}<select name="lang"><option value="en" ${s.lang === 'en' ? 'selected' : ''}>English</option><option value="es" ${s.lang === 'es' ? 'selected' : ''}>Español</option></select></label>
      <label class="check"><input name="sound" type="checkbox" ${s.sound ? 'checked' : ''}>${w.sound}</label>
      <fieldset><legend>${w.recordPro}</legend><label>${w.proName}<input name="pro" maxlength="10" pattern="[A-Za-z0-9 ]+" autocomplete="off"></label>
        <button type="button" data-do="record">${w.startRecording}</button>${pro ? `<button type="button" data-do="unpro">${esc(fill(w.removePro, { N: pro.name }))}</button>` : ''}</fieldset>
      <div class="row"><button type="button" data-do="wall">${w.openBoard}</button><button type="button" data-do="csv">${w.exportCsv}</button><button type="button" data-do="clear">${w.clear}</button></div>
      <button class="main" value="close">${w.close}</button></form>`;
    dialog.showModal();
  }
  dialog.addEventListener('change', (e) => {
    const { name, value, checked } = e.target;
    if (name === 'target') store.set({ target: Math.max(0, Number(value) || 0) });
    if (name === 'sound') store.set({ sound: checked });
    if (name === 'event') store.set({ event: value.trim() });
    if (name === 'magnet') {
      store.set({ magnet: value });
      paint();
    }
    if (name === 'lang') {
      store.set({ lang: value });
      staffRefresh();
    }
  });
  const staffRefresh = () => {
    dialog.close();
    home();
    staff();
  };
  dialog.addEventListener('click', (e) => {
    const action = e.target.dataset?.do;
    if (!action) return;
    if (action === 'record') {
      const input = $('[name=pro]', dialog);
      const name = input.value.trim().toUpperCase();
      if (!name || !input.checkValidity()) {
        input.reportValidity();
        input.focus();
        return;
      }
      dialog.close();
      recording = name;
      start('solo');
    } else if (action === 'unpro') {
      store.setPro(null);
      staffRefresh();
    } else if (action === 'wall') window.open(`${location.href.split('#')[0]}#board`, 'call-it-board');
    else if (action === 'csv') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([store.csv()], { type: 'text/csv' }));
      a.download = 'call-it-scores.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } else if (action === 'clear') {
      if (e.target.dataset.sure) {
        store.clearToday();
        staffRefresh();
      } else {
        e.target.dataset.sure = '1';
        e.target.textContent = fill(t().clearSure, { N: store.today().length });
      }
    }
  });
  dialog.addEventListener('close', () => view === 'home' && home());

  // ---------- input ----------
  screen.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.mode) start(b.dataset.mode);
    else if ('staff' in b.dataset) staff();
    else if ('home' in b.dataset) home();
    else if ('again' in b.dataset) start(mode);
    else if (b.dataset.risk) risk(b.dataset.risk === '1');
    else if (b.dataset.turn) turn(...b.dataset.turn.split(',').map(Number));
  });
  screen.addEventListener('submit', (e) => {
    e.preventDefault();
    sign();
  });

  const SOLO = { 1: 0, 2: 1, 3: 2, a: 0, b: 1, c: 2, ArrowLeft: 0, ArrowDown: 1, ArrowRight: 2 };
  const DUEL = { a: [0, 0], s: [0, 1], d: [0, 2], j: [1, 0], k: [1, 1], l: [1, 2] };
  addEventListener('keydown', (e) => {
    idleAt = performance.now() + IDLE_MS;
    if (dialog.open || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === 'Escape' && view !== 'home') return home();
    if (view === 'home') {
      const pick = { 1: 'solo', 2: 'duel', 3: 'rival' }[key];
      if (pick) start(pick);
    } else if (view === 'offer') {
      const yes = mode !== 'duel' ? '1' : game.state.gambler === 0 ? 'a' : 'j';
      const no = mode !== 'duel' ? '2' : game.state.gambler === 0 ? 'd' : 'l';
      if (key === yes) risk(true);
      else if (key === no) risk(false);
    } else if (view === 'match') {
      if (mode === 'duel') {
        if (DUEL[key]) press(...DUEL[key]);
      } else if (key in SOLO) press(0, SOLO[key]);
    } else if (view === 'result' && signing && performance.now() > signing.ready) {
      if (/^[a-z]$/.test(key)) {
        signing.letters[signing.at] = key.toUpperCase();
        signing.at = Math.min(2, signing.at + 1);
        sound.key();
        drawLetters();
      } else if (key === 'ArrowUp' || key === 'ArrowDown') {
        e.preventDefault();
        turn(signing.at, key === 'ArrowUp' ? 1 : -1);
      } else if (key === 'ArrowLeft' || key === 'Backspace') {
        signing.at = Math.max(0, signing.at - 1);
        drawLetters();
      } else if (key === 'ArrowRight') {
        signing.at = Math.min(2, signing.at + 1);
        drawLetters();
      } else if (key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') sign();
    }
  });
  addEventListener('pointerdown', () => (idleAt = performance.now() + IDLE_MS));
  addEventListener('contextmenu', (e) => e.preventDefault());

  let shape = innerWidth / innerHeight < 0.95;
  addEventListener('resize', () => {
    const next = innerWidth / innerHeight < 0.95;
    if (next === shape) return;
    shape = next;
    board.clear();
    board.layout();
    if (game && view === 'match') drawHud();
  });

  // ---------- clock ----------
  let last = performance.now();
  function frame(now) {
    const dt = now - last;
    last = now;
    if ((view === 'match' || view === 'offer') && game) {
      game.tick(dt);
      const s = game.state;
      if (s.phase === 'live') board.setTime(s.clock, s.finale ? number(s.players[s.gambler].score) : game.worth(), s.finale ? FINALE_MS : ROUND_MS);
      for (const event of game.drain()) handle(event);
    }
    // Walk away and the board cleans itself for the next person in line.
    const abandoned = view === 'match' && game && game.state.players[0].log.length >= 4 && game.state.players.every((p) => p.kind !== 'human' || p.log.slice(-4).every((l) => !l.answer));
    if (abandoned || (view === 'result' && now > idleAt)) home();
    requestAnimationFrame(frame);
  }
  store.onChange(() => {
    const list = view === 'home' && !dialog.open && $('.today');
    if (list) list.innerHTML = `<h2>${t().board}</h2>${scoreRows(5)}${prizeLine()}`;
  });
  home();
  requestAnimationFrame(frame);
}
