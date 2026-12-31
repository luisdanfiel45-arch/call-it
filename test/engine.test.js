import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMatch, makeFinale, FINALE_MS, certainty, scoreRound, pointsAt, playMatch, coachAnswer, ROUNDS, ROUND_MS, POINTS_MAX, POINTS_MIN, FIRST_FAKE_ROUND } from '../src/model.js';
import { createMatch, profile, reaction } from '../src/match.js';
import { study, mood, withEcho, ECHO_MATE } from '../src/echo.js';
import { createStore, isBlocked } from '../src/store.js';
import { WORDS, SITE_NAMES, fill } from '../src/words.js';
import { canWrite, ink } from '../src/ink.js';
import { makeRng } from '../src/rng.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};

test('a seed always produces the same match', () => {
  assert.deepEqual(makeMatch(42), makeMatch(42));
  assert.notDeepEqual(makeMatch(42), makeMatch(43));
});

test('rounds are well formed and fakes wait until they are announced', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const { rounds } = makeMatch(seed);
    assert.equal(rounds.length, ROUNDS);
    for (const r of rounds) {
      if (r.index < FIRST_FAKE_ROUND) assert.equal(r.fake, false);
      if (r.fake) assert.notEqual(r.decoy, r.target);
      assert.ok(r.calls.length >= 5);
      assert.ok(r.calls.every((c, i) => c.at < ROUND_MS && (i === 0 || c.at > r.calls[i - 1].at)));
    }
  }
});

test('targets are fair across sites', () => {
  const n = [0, 0, 0];
  for (let s = 1; s <= 3000; s++) for (const r of makeMatch(s).rounds) n[r.target]++;
  const total = n[0] + n[1] + n[2];
  for (const c of n) assert.ok(Math.abs(c / total - 1 / 3) < 0.01, String(n));
});

test('certainty is a calibrated probability', () => {
  let said = 0;
  let right = 0;
  let count = 0;
  for (let s = 1; s <= 1500; s++) {
    for (const r of makeMatch(s).rounds) {
      const p = certainty(r, 3000);
      assert.ok(Math.abs(p[0] + p[1] + p[2] - 1) < 1e-9);
      const best = Math.max(...p);
      said += best;
      right += p.indexOf(best) === r.target ? 1 : 0;
      count++;
    }
  }
  assert.ok(Math.abs(said / count - right / count) < 0.015, `${said / count} vs ${right / count}`);
});

test('scoring rewards early, correct calls and resets the streak on a miss', () => {
  const round = { target: 1 };
  assert.equal(pointsAt(0), POINTS_MAX);
  assert.equal(pointsAt(ROUND_MS), POINTS_MIN);
  assert.deepEqual(scoreRound(round, { site: 1, at: 0 }, 2), { correct: true, points: 1000, bonus: 100, streak: 3 });
  assert.deepEqual(scoreRound(round, { site: 0, at: 0 }, 5), { correct: false, points: 0, bonus: 0, streak: 0 });
  assert.equal(scoreRound(round, null, 5).points, 0);
});

test('reading the room clearly beats guessing', () => {
  const mean = (bot) => {
    let s = 0;
    for (let i = 1; i <= 800; i++) s += playMatch(makeMatch(i), bot).score;
    return s / 800;
  };
  const coach = mean((r) => coachAnswer(r));
  const hasty = mean((r) => ({ site: r.calls[0].site, at: r.calls[0].at }));
  assert.ok(coach > hasty * 1.5, `${coach} vs ${hasty}`);
});

test('soak: 1500 matches with erratic players always finish cleanly', () => {
  const rng = makeRng(7);
  let gambles = 0;
  for (let i = 0; i < 1500; i++) {
    const solo = i % 2 === 0;
    const game = createMatch({ seed: i + 1, scoreToBeat: 9000, players: solo ? i % 4 === 0 ? [{ kind: 'human' }] : [{ kind: 'human' }, { kind: 'coach' }] : [{ kind: 'human' }, { kind: 'human' }] });
    let steps = 0;
    while (!game.state.done) {
      game.tick(rng.range(0, 260));
      if (rng.next() < 0.08) game.call(rng.int(3), rng.int(3)); // includes a player that does not exist
      if (rng.next() < 0.05) game.decide(rng.int(2), rng.next() < 0.7);
      game.drain();
      assert.ok(++steps < 20000);
    }
    for (const p of game.state.players) {
      assert.equal(p.log.length, ROUNDS);
      if (!p.gamble) assert.equal(p.score, p.log.reduce((s, l) => s + l.points + l.bonus, 0));
      else assert.ok(p.gamble.correct ? p.score > p.gamble.before : p.score === 0);
      if (p.gamble) gambles++;
      profile(p.log);
    }
    game.tick(500);
    assert.equal(game.call(0, 0), false);
  }
  assert.ok(gambles > 50, `only ${gambles} gambles were played`);
});

test('a second press cannot change a call', () => {
  const game = createMatch({ seed: 5, players: [{ kind: 'human' }, { kind: 'human' }] });
  while (game.state.phase !== 'live') game.tick(50);
  assert.equal(game.call(0, 1), true);
  assert.equal(game.call(0, 2), false);
  assert.equal(game.state.players[0].answer.site, 1);
});

test('a recorded run replays to the same score', () => {
  const first = createMatch({ seed: 77, players: [{ kind: 'human' }] });
  while (!first.state.done) {
    first.tick(16);
    if (first.state.phase === 'live' && first.state.clock > 2500) first.call(0, first.state.match.rounds[first.state.index].calls[2].site);
  }
  const p = first.state.players[0];
  const again = createMatch({ seed: 77, players: [{ kind: 'human' }, { kind: 'ghost', answers: p.log.map((l) => l.answer) }] });
  while (!again.state.done) again.tick(16);
  assert.equal(again.state.players[1].score, p.score);
});

const past = (n, { follow, site = 1, at = 3000, correct = true }) =>
  Array.from({ length: n }, () => ({ answer: { site, at }, correct, target: site, echo: { site: follow ? site : (site + 1) % 3, at: at - 500 } }));

test('Echo adapts to the player it is studying', () => {
  const tricks = (log) => {
    const rng = makeRng(3);
    let t = 0;
    for (let i = 0; i < 400; i++) t += mood(study(log), rng).trick;
    return t / 400;
  };
  assert.ok(tricks(past(8, { follow: true })) > 0.4, 'it plays with someone who always believes it');
  assert.ok(tricks(past(8, { follow: false })) < 0.15, 'it tries to win back someone who ignores it');
  assert.ok(tricks(past(8, { follow: true, correct: false })) < 0.2, 'it eases off when the player is struggling');
  const round = makeMatch(4).rounds[0];
  const spoke = (at) => {
    const rng = makeRng(9);
    let s = 0;
    for (let i = 0; i < 300; i++) s += withEcho(round, past(6, { follow: true, at }), rng, { length: ROUND_MS, always: true }).echo.at;
    return s / 300;
  };
  assert.ok(spoke(4500) > spoke(1800) + 1000, 'it speaks just before the player usually decides');
  assert.equal(study(past(5, { follow: true, site: 2 })).favourite, 2);
  assert.ok(makeMatch(4).rounds.every((r) => r.calls.every((c) => c.mate !== ECHO_MATE)));
});

test('certainty stays calibrated with Echo in the mix', () => {
  const rng = makeRng(21);
  let said = 0;
  let right = 0;
  let n = 0;
  for (let s = 1; s <= 1200; s++) {
    for (const base of makeMatch(s).rounds) {
      const r = withEcho(base, past(6, { follow: s % 2 === 0, site: s % 3 }), rng, { length: ROUND_MS, always: true });
      const p = certainty(r, 3600);
      said += Math.max(...p);
      right += p.indexOf(Math.max(...p)) === r.target ? 1 : 0;
      n++;
    }
  }
  assert.ok(Math.abs(said / n - right / n) < 0.015, `${said / n} vs ${right / n}`);
});

test('Echo says the line that fits what happened', () => {
  const heard = { site: 1, at: 900 };
  assert.equal(reaction({ correct: false, answer: { site: 0, at: 2000 }, target: 1, echo: heard }, 0), 'told');
  assert.equal(reaction({ correct: false, answer: { site: 0, at: 500 }, target: 1, echo: heard }, 0), 'why');
  assert.equal(reaction({ correct: false, answer: null, target: 1, echo: heard }, 0), 'wake');
  assert.equal(reaction({ correct: true, answer: { site: 1, at: 2000 }, target: 1, echo: null }, 3), 'go');
  assert.equal(reaction({ correct: true, answer: { site: 1, at: 2000 }, target: 1, echo: null }, 1), null);
});

test('all or nothing: only for a losing human, and it really decides', () => {
  const run = (opts, choose) => {
    const game = createMatch({ seed: 12, players: [{ kind: 'human' }], ...opts });
    let offered = false;
    while (!game.state.done) {
      game.tick(20);
      const s = game.state;
      if (s.phase === 'live' && !s.finale && s.clock > 3000) game.call(0, s.index < 6 ? s.match.rounds[s.index].target : 0);
      if (s.phase === 'offer') {
        offered = true;
        assert.equal(game.decide(1, true), false);
        game.decide(0, choose !== 'no');
      }
      if (s.phase === 'live' && s.finale && choose !== 'freeze') game.call(0, choose === 'win' ? s.finale.target : (s.finale.target + 1) % 3);
    }
    return { offered, ...game.state.players[0] };
  };
  const safe = run({ scoreToBeat: 0 }, 'win');
  assert.equal(safe.offered, false);
  assert.equal(run({ scoreToBeat: 99999 }, 'no').score, safe.score);
  assert.equal(run({ scoreToBeat: 99999 }, 'win').score, Math.round((safe.score * 1.5) / 10) * 10);
  assert.equal(run({ scoreToBeat: 99999 }, 'lose').score, 0);
  assert.equal(run({ scoreToBeat: 99999 }, 'freeze').score, 0);
  assert.equal(run({ scoreToBeat: 99999, gamble: false }, 'win').offered, false);
  assert.equal(run({ scoreToBeat: safe.score }, 'win').offered, false, 'nobody who is winning is asked');
  for (let s = 1; s < 200; s++) assert.ok(makeFinale(makeRng(s)).calls.every((c) => c.at < FINALE_MS && c.kind !== 'see'));
});

test('leaderboard ranks, separates days, survives damage and exports', () => {
  let time = new Date(2027, 0, 5, 12).getTime();
  const storage = memory();
  const store = createStore({ storage, now: () => time++ });
  store.add({ name: 'AAA', score: 500, hits: 3, mode: 'solo' });
  store.add({ name: 'BBB', score: 900, hits: 5, mode: 'solo' });
  assert.deepEqual(store.today().map((s) => s.name), ['BBB', 'AAA']);
  assert.equal(store.rankOf(700), 2);
  time = new Date(2027, 0, 6, 12).getTime();
  assert.equal(store.today().length, 0);
  store.add({ name: 'CCC', score: 1, hits: 1, mode: 'solo' });
  store.clearToday();
  assert.equal(store.all().length, 2);
  assert.equal(store.csv().split('\n').length, 3);
  assert.equal(createStore({ storage }).all().length, 2);
  storage.setItem('call-it/v1', '{broken');
  assert.equal(createStore({ storage }).all().length, 0);
  const full = createStore({ storage: { getItem: () => null, setItem: () => { throw new Error('full'); } } });
  full.add({ name: 'DDD', score: 5, hits: 1, mode: 'solo' });
  assert.equal(full.today().length, 1);
  assert.ok(isBlocked('KKK'));
});

test('starts in the browser language until staff choose one', () => {
  const storage = memory();
  const store = createStore({ storage, lang: 'es' });
  assert.equal(store.settings().lang, 'es');
  store.set({ lang: 'en' });
  assert.equal(createStore({ storage, lang: 'es' }).settings().lang, 'en');
});

test('both languages have the same keys and every marker line can be drawn', () => {
  assert.deepEqual(Object.keys(WORDS.en).sort(), Object.keys(WORDS.es).sort());
  for (const w of Object.values(WORDS)) {
    const lines = [...w.see, ...w.hear, ...w.guess, ...w.echo, ...Object.values(w.says)].map((l) => fill(l, { S: SITE_NAMES[0] }));
    const cards = [w.allIn, w.allInCard, w.comeback, w.ruined, w.echoName, w.ready, w.round, w.last, w.fakes, w.faked, w.nailed, w.streak, w.wrong, w.froze, w.wonDuel, w.tie, w.beat, w.lost, w.recorded, ...Object.values(w.styles).map((s) => s[0])].map((l) => fill(l, { N: 'ABC 9' }));
    for (const l of [...lines, ...cards]) assert.ok(canWrite(l), l);
  }
  assert.ok(ink('HELLO').includes('<path'));
});
