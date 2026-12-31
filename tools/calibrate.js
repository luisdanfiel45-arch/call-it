/** Plays thousands of matches with simple bots to check that the risk/patience trade-off holds. */
import { makeMatch, playMatch, coachAnswer, certainty, makeRound, scoreRound, ROUND_MS, FIRST_FAKE_ROUND } from '../src/model.js';
import { makeRng } from '../src/rng.js';

const N = Number(process.argv[2] ?? 3000);
const REACTION = 420; // ms a person needs after the deciding callout

const late = (answer) => answer && { ...answer, at: Math.min(ROUND_MS - 10, answer.at + REACTION) };
const majority = (round, now) => {
  const n = [0, 0, 0];
  for (const c of round.calls) if (c.at <= now) n[c.site]++;
  return n.indexOf(Math.max(...n));
};
const bots = {
  'first voice': (r) => ({ site: r.calls[0].site, at: r.calls[0].at }),
  'second voice': (r) => ({ site: majority(r, r.calls[1].at), at: r.calls[1].at }),
  'majority at 3 s': (r) => ({ site: majority(r, 3000), at: 3000 }),
  'majority at the end': (r) => ({ site: majority(r, ROUND_MS), at: ROUND_MS - 500 }),
  'last eyewitness': (r) => {
    const s = r.calls.find((c) => c.kind === 'see' && (!r.canFake || c.at > 2600)) ?? r.calls.at(-1);
    return { site: s.site, at: s.at };
  },
  coach: (r) => coachAnswer(r),
};

console.log(`best threshold per round type (${N * 4} rounds each)`);
for (const [label, index] of [['plain', 0], ['fake', FIRST_FAKE_ROUND]]) {
  const rng = makeRng(99);
  const rounds = Array.from({ length: N * 4 }, () => makeRound(index, rng));
  const table = [];
  for (let th = 0.5; th <= 0.951; th += 0.05) {
    const sum = rounds.reduce((s, r) => s + scoreRound(r, late(coachAnswer(r, th)), 0).points, 0);
    table.push([th, sum / rounds.length]);
  }
  const best = table.reduce((a, b) => (b[1] > a[1] ? b : a));
  console.log(' ', label.padEnd(6), table.map(([t, v]) => `${t.toFixed(2)}:${v.toFixed(0)}`).join('  '), ' -> ', best[0].toFixed(2));
}

console.log(`\nfull matches, ${N} seeds, ${REACTION} ms reaction added`);
for (const [name, bot] of Object.entries(bots)) {
  const runs = Array.from({ length: N }, (_, i) => playMatch(makeMatch(i + 1), (r) => late(bot(r))));
  const scores = runs.map((r) => r.score).sort((a, b) => a - b);
  const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  const at = mean(runs.flatMap((r) => r.log.map((l) => l.answer.at)));
  console.log(' ', name.padEnd(20), 'score', mean(scores).toFixed(0).padStart(5), ' p10', scores[Math.floor(N * 0.1)], ' p90', scores[Math.floor(N * 0.9)],
    ' hits', mean(runs.map((r) => r.hits)).toFixed(1), ' called at', (at / 1000).toFixed(1) + 's');
}
const dur = Array.from({ length: 500 }, (_, i) => makeMatch(i + 1)).map((m) => m.rounds.reduce((s, r) => s + late(coachAnswer(r)).at, 0));
console.log(`\nplay time with coach timing: ${(dur.reduce((a, b) => a + b, 0) / dur.length / 1000).toFixed(0)} s + reveals`);
console.log('sanity: certainty before any callout =', certainty(makeMatch(1).rounds[0], 0).map((x) => x.toFixed(2)).join('/'));

// ---- Echo and the all-or-nothing round ----
const { withEcho, study } = await import('../src/echo.js');
const { FINALE_MS, FINALE_GAIN } = await import('../src/model.js');
const early = (r) => r.calls.filter((c) => c.kind !== 'echo');
const noEcho = (r) => ({ ...r, calls: early(r) });
console.log('\nEcho: what happens to different players');
const styles = {
  'always believes Echo': (r) => (r.echo ? { site: r.echo.site, at: r.echo.at } : bots['last eyewitness'](r)),
  'never listens to Echo': (r) => bots['last eyewitness'](noEcho(r)),
  'eyewitness, Echo breaks doubt': (r) => {
    const s = r.calls.find((c) => (c.kind === 'see' && (!r.canFake || c.at > 2600)));
    return s && s.kind === 'see' ? { site: s.site, at: s.at } : r.echo ? { site: r.echo.site, at: r.echo.at } : { site: r.calls.at(-1).site, at: r.calls.at(-1).at };
  },
  coach: (r) => coachAnswer(r),
};
for (const [name, bot] of Object.entries(styles)) {
  const runs = Array.from({ length: N }, (_, i) => playMatch(makeMatch(i + 1), (r) => late(bot(r))));
  const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  const seen = runs.map((r) => study(r.log));
  console.log(' ', name.padEnd(30), 'score', mean(runs.map((r) => r.score)).toFixed(0), ' Echo told the truth', (100 * mean(seen.map((s) => s.truths / Math.max(1, s.told)))).toFixed(0) + '%', ' followed', (100 * mean(seen.map((s) => s.followed / Math.max(1, s.heard)))).toFixed(0) + '%');
}
let sure = 0;
let first = 0;
for (let i = 1; i <= N * 2; i++) {
  const m = makeMatch(i);
  const f = withEcho(m.finale, [], makeRng(i * 7), { length: FINALE_MS, always: true });
  const p = certainty(f, FINALE_MS - 450);
  sure += p.indexOf(Math.max(...p)) === f.target ? 1 : 0;
  first += f.calls[0].site === f.target ? 1 : 0;
}
console.log(`\nall or nothing: a perfect reader wins ${((100 * sure) / (N * 2)).toFixed(0)}%, first voice ${((100 * first) / (N * 2)).toFixed(0)}%; break-even is ${(100 / FINALE_GAIN).toFixed(0)}%`);
