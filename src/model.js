import { makeRng } from './rng.js';
import { withEcho, echoRng } from './echo.js';

export const SITES = 3;
export const ROUNDS = 12;
export const ROUND_MS = 6000;
export const FIRST_FAKE_ROUND = 3; // zero-based: round 4 on screen
export const FAKE_CHANCE = 0.5;
export const SWITCH_FROM = 1600;
export const SWITCH_TO = 2900;

/**
 * How often each kind of callout names the site the enemy is at right now.
 * With three sites, a coin-flip callout would be right 33% of the time.
 */
export const KINDS = {
  guess: { accuracy: 0.42 },
  hear: { accuracy: 0.62 },
  see: { accuracy: 0.9 },
};

const otherSite = (site, rng) => (site + 1 + rng.int(SITES - 1)) % SITES;

function pickKind(at, rng) {
  // Nobody has eyes on the enemy in the first second; better information arrives later.
  const see = at < 1000 ? 0 : 0.14 + 0.36 * (at / ROUND_MS);
  const hear = at < 1000 ? 0.3 : 0.4;
  const r = rng.next();
  return r < see ? 'see' : r < see + hear ? 'hear' : 'guess';
}

/** One round: where the enemy really goes, and what five teammates say about it. */
export function makeRound(index, rng) {
  const target = rng.int(SITES);
  const canFake = index >= FIRST_FAKE_ROUND;
  const fake = canFake && rng.next() < FAKE_CHANCE;
  const decoy = fake ? otherSite(target, rng) : null;
  const switchAt = fake ? rng.range(SWITCH_FROM, SWITCH_TO) : null;

  const calls = [];
  let at = rng.range(300, 520);
  let lastMate = -1;
  while (at < ROUND_MS - 350) {
    const kind = pickKind(at, rng);
    const apparent = fake && at < switchAt ? decoy : target;
    const site = rng.next() < KINDS[kind].accuracy ? apparent : otherSite(apparent, rng);
    let mate = rng.int(4); // the fifth seat belongs to Echo
    if (mate === lastMate) mate = (mate + 1) % 4;
    lastMate = mate;
    calls.push({ at: Math.round(at), site, kind, mate, line: rng.int(4) });
    at += rng.range(430, 760);
  }
  return { index, target, canFake, fake, decoy, switchAt, calls };
}

export const FINALE_MS = 3800;

/** The all-or-nothing round: short, loud and unclear, so it stays a real gamble even for a good reader. */
export function makeFinale(rng) {
  const target = rng.int(SITES);
  const calls = [];
  let at = rng.range(200, 380);
  let mate = rng.int(4);
  while (at < FINALE_MS - 300) {
    const r = rng.next();
    const kind = r < 0.3 ? 'hear' : 'guess'; // nobody sees anything in the last stand
    const site = rng.next() < KINDS[kind].accuracy ? target : otherSite(target, rng);
    calls.push({ at: Math.round(at), site, kind, mate, line: rng.int(4) });
    mate = (mate + 1 + rng.int(3)) % 4;
    at += rng.range(420, 680);
  }
  return { index: ROUNDS, target, canFake: false, fake: false, decoy: null, switchAt: null, calls, finale: true };
}

/** Win and your score grows by half; miss and it is gone. */
export const FINALE_GAIN = 1.5;

export function makeMatch(seed) {
  const rng = makeRng(seed);
  const rounds = Array.from({ length: ROUNDS }, (_, i) => makeRound(i, rng));
  return { seed, rounds, finale: makeFinale(rng) };
}

const likelihood = (call, apparent, target) => {
  if (call.like) return call.like[target];
  const { accuracy } = KINDS[call.kind];
  return call.site === apparent ? accuracy : (1 - accuracy) / (SITES - 1);
};

const SWITCH_STEPS = 17;

/**
 * Exact Bayesian read of everything heard up to `now`.
 * It knows the rules of the game (fakes exist, when they can switch), never the answer.
 * @returns {number[]} one probability per site, adding up to 1
 */
export function certainty(round, now) {
  const heard = round.calls.filter((c) => c.at <= now);
  const pFake = round.canFake ? FAKE_CHANCE : 0;
  const weight = [0, 0, 0];
  for (let t = 0; t < SITES; t++) {
    weight[t] += (1 - pFake) * heard.reduce((p, c) => p * likelihood(c, t, t), 1);
    if (!pFake) continue;
    for (let d = 0; d < SITES; d++) {
      if (d === t) continue;
      for (let k = 0; k < SWITCH_STEPS; k++) {
        const sw = SWITCH_FROM + ((k + 0.5) / SWITCH_STEPS) * (SWITCH_TO - SWITCH_FROM);
        const p = heard.reduce((acc, c) => acc * likelihood(c, c.at < sw ? d : t, t), 1);
        weight[t] += (pFake / (SITES - 1) / SWITCH_STEPS) * p;
      }
    }
  }
  const total = weight[0] + weight[1] + weight[2];
  return weight.map((w) => w / total);
}

export const POINTS_MAX = 1000;
export const POINTS_MIN = 400;
export const STREAK_BONUS = 50;
export const STREAK_CAP = 5;

/** Value of a correct call made `at` ms into the round. */
export function pointsAt(at) {
  const t = Math.min(1, Math.max(0, at / ROUND_MS));
  return Math.round((POINTS_MAX - (POINTS_MAX - POINTS_MIN) * t) / 10) * 10;
}

/** `answer` is { site, at } or null when the player froze. */
export function scoreRound(round, answer, streak) {
  const correct = !!answer && answer.site === round.target;
  if (!correct) return { correct, points: 0, bonus: 0, streak: 0 };
  const bonus = Math.min(streak, STREAK_CAP) * STREAK_BONUS;
  return { correct, points: pointsAt(answer.at), bonus, streak: streak + 1 };
}

/** Certainty the coach waits for. Tuned by tools/calibrate.js, not by hand. */
export const COACH_THRESHOLD = { plain: 0.77, fake: 0.79 };

export function coachAnswer(round, threshold = round.canFake ? COACH_THRESHOLD.fake : COACH_THRESHOLD.plain) {
  for (const call of round.calls) {
    const p = certainty(round, call.at);
    const best = p.indexOf(Math.max(...p));
    if (p[best] >= threshold) return { site: best, at: call.at, certainty: p[best] };
  }
  const at = ROUND_MS - 100;
  const p = certainty(round, at);
  const site = p.indexOf(Math.max(...p));
  return { site, at, certainty: p[site] };
}

export function playMatch(match, strategy) {
  let streak = 0;
  let score = 0;
  let hits = 0;
  const log = [];
  const rng = makeRng(echoRng(match.seed));
  for (const base of match.rounds) {
    const round = withEcho(base, log, rng, { length: ROUND_MS });
    const answer = strategy(round);
    const result = scoreRound(round, answer, streak);
    streak = result.streak;
    score += result.points + result.bonus;
    hits += result.correct ? 1 : 0;
    log.push({ answer, echo: round.echo, target: round.target, ...result });
  }
  return { score, hits, log };
}
