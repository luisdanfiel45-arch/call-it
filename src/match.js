import { makeMatch, scoreRound, coachAnswer, certainty, pointsAt, ROUND_MS, FIRST_FAKE_ROUND, FINALE_MS, FINALE_GAIN } from './model.js';
import { withEcho, echoRng, study } from './echo.js';
import { makeRng } from './rng.js';

/** Time to read the card before a round: long for the first one and when fakes are introduced. */
export const leadFor = (index) => (index === 0 ? 2600 : index === FIRST_FAKE_ROUND ? 2800 : 750);
export const REVEAL_MS = 1500;
export const OFFER_MS = 7000;
export const FINALE_LEAD_MS = 2000;
export const FINALE_REVEAL_MS = 2600;
export const NUDGE_MS = 4300; // still no call by now: Echo loses patience
const RISK_FLOOR = 1000; // below this there is nothing worth risking
const REACH = 2500; // further behind than this, one round should not decide a duel
const COACH_REACTION = 380;

/**
 * @typedef {{ site: number, at: number }} Answer
 * @typedef {{ kind: 'human' | 'coach' | 'ghost', answers?: (Answer | null)[], score: number, streak: number, hits: number, answer: Answer | null, log: object[], gamble?: object }} Player
 */

/**
 * Runs one match with no DOM and no timers: feed it elapsed time and calls, read events back.
 * players: [{ kind: 'human' } | { kind: 'coach' } | { kind: 'ghost', answers }]
 * scoreToBeat: in a solo match, finishing under it opens the all-or-nothing round. 0 turns it off.
 */
export function createMatch({ seed, players, scoreToBeat = 0, gamble = true }) {
  const match = makeMatch(seed);
  const echo = makeRng(echoRng(seed));
  const state = {
    seed,
    match,
    phase: 'lead',
    index: 0,
    clock: 0,
    shown: 0,
    nudged: false,
    finale: null,
    gambler: null,
    done: false,
    /** @type {Player[]} */
    players: players.map((p) => ({ ...p, score: 0, streak: 0, hits: 0, answer: null, log: [] })),
  };
  let events = [];
  const emit = (type, data = {}) => events.push({ type, ...data });
  const round = () => state.finale ?? match.rounds[state.index];
  const length = () => (state.finale ? FINALE_MS : ROUND_MS);

  /** Echo studies one person: the only human, or whoever is ahead in a duel. */
  const student = () => state.players.filter((p) => p.kind === 'human').reduce((a, b) => (!a || b.score > a.score ? b : a), null) ?? state.players[0];
  const open = () => {
    match.rounds[state.index] = withEcho(match.rounds[state.index], student().log, echo, { length: ROUND_MS });
    state.nudged = false;
    emit('round', { round: round() });
  };

  const planned = (p) => {
    if (p.kind === 'coach') {
      const a = coachAnswer(round());
      return { site: a.site, at: Math.min(ROUND_MS - 20, a.at + COACH_REACTION) };
    }
    return p.kind === 'ghost' ? p.answers[state.index] ?? null : null;
  };

  function settle() {
    const r = round();
    state.players.forEach((p, i) => {
      const result = scoreRound(r, p.answer, p.streak);
      p.streak = result.streak;
      p.score += result.points + result.bonus;
      p.hits += result.correct ? 1 : 0;
      const sure = p.answer ? certainty(r, p.answer.at)[p.answer.site] : null;
      p.log.push({ answer: p.answer, sure, target: r.target, fake: r.fake, echo: r.echo, ...result });
      emit('result', { player: i, ...result, answer: p.answer });
    });
    state.phase = 'reveal';
    state.clock = 0;
    emit('reveal', { round: r });
  }

  /** Who may stake everything: a human who is about to lose and still has something to lose. */
  function lastChance() {
    if (!gamble) return null;
    const [a, b] = state.players;
    if (!b) return a.kind === 'human' && scoreToBeat > 0 && a.score < scoreToBeat && a.score >= RISK_FLOOR ? 0 : null;
    const behind = a.score < b.score ? 0 : 1;
    const gap = Math.abs(a.score - b.score);
    const p = state.players[behind];
    return p.kind === 'human' && gap > 0 && gap <= REACH && p.score >= RISK_FLOOR ? behind : null;
  }

  function finish() {
    state.done = true;
    state.phase = 'over';
    emit('over', { players: state.players });
  }

  /** Answer to the offer. Saying no keeps the score as it is. */
  function decide(playerIndex, yes) {
    if (state.phase !== 'offer' || playerIndex !== state.gambler) return false;
    if (!yes) {
      finish();
      return true;
    }
    state.finale = withEcho(match.finale, state.players[playerIndex].log, echo, { length: FINALE_MS, always: true });
    state.players.forEach((p) => (p.answer = null));
    state.phase = 'lead';
    state.clock = 0;
    state.nudged = true;
    emit('finale', { round: state.finale, player: playerIndex });
    return true;
  }

  function settleFinale() {
    const p = state.players[state.gambler];
    const rival = state.players[1 - state.gambler];
    const before = p.score;
    const correct = !!p.answer && p.answer.site === state.finale.target;
    if (!correct) p.score = 0;
    else p.score = rival ? rival.score + 10 : Math.round((before * FINALE_GAIN) / 10) * 10;
    p.gamble = { correct, before, after: p.score };
    state.phase = 'reveal';
    state.clock = 0;
    emit('gambled', { player: state.gambler, round: state.finale, answer: p.answer, ...p.gamble });
  }

  function call(playerIndex, site) {
    const p = state.players[playerIndex];
    if (state.phase !== 'live' || !p || p.kind !== 'human' || p.answer) return false;
    if (state.finale && playerIndex !== state.gambler) return false;
    p.answer = { site, at: Math.round(state.clock) };
    emit('called', { player: playerIndex, site, at: p.answer.at });
    if (state.finale) settleFinale();
    else if (state.players.every((q) => q.kind !== 'human' || q.answer)) {
      // Rivals driven by the machine still get the call they had planned.
      for (const q of state.players) if (q.kind !== 'human' && !q.answer) q.answer = planned(q);
      settle();
    }
    return true;
  }

  function tick(dt) {
    if (state.done) return;
    state.clock += Math.max(0, Math.min(dt, 100)); // a stalled tab pauses the round instead of eating it
    if (state.phase === 'offer') {
      if (state.clock >= OFFER_MS) finish();
      return;
    }
    if (state.phase === 'lead' && state.clock >= (state.finale ? FINALE_LEAD_MS : leadFor(state.index))) {
      state.phase = 'live';
      state.clock = 0;
      state.shown = 0;
      emit('live', { round: round() });
    }
    if (state.phase === 'live') {
      const r = round();
      while (state.shown < r.calls.length && r.calls[state.shown].at <= state.clock) {
        emit('callout', { call: r.calls[state.shown], order: state.shown });
        state.shown++;
      }
      if (!state.finale) {
        state.players.forEach((p, i) => {
          if (p.kind === 'human' || p.answer) return;
          const plan = planned(p);
          if (plan && plan.at <= state.clock) {
            p.answer = plan;
            emit('called', { player: i, site: plan.site, at: plan.at });
          }
        });
      }
      if (!state.nudged && state.clock >= NUDGE_MS) {
        state.nudged = true;
        emit('nudge');
      }
      if (state.clock >= length()) state.finale ? settleFinale() : settle();
    } else if (state.phase === 'reveal' && state.clock >= (state.finale ? FINALE_REVEAL_MS : REVEAL_MS)) {
      state.clock = 0;
      if (state.finale) finish();
      else if (state.index + 1 < match.rounds.length) {
        state.index++;
        state.phase = 'lead';
        state.players.forEach((p) => (p.answer = null));
        open();
      } else {
        state.gambler = lastChance();
        if (state.gambler === null) finish();
        else {
          state.phase = 'offer';
          emit('offer', { player: state.gambler });
        }
      }
    }
  }

  open();
  return {
    state,
    tick,
    call,
    decide,
    length,
    worth: () => (state.phase === 'live' ? pointsAt(state.clock) : pointsAt(0)),
    drain: () => {
      const out = events;
      events = [];
      return out;
    },
  };
}

/** What Echo says about the round that just ended, or null when it keeps quiet. */
export function reaction(entry, streak) {
  if (!entry.correct && entry.answer && entry.echo && entry.echo.site === entry.target && entry.echo.at < entry.answer.at) return 'told';
  if (!entry.answer) return 'wake';
  if (!entry.correct) return 'why';
  return streak >= 3 ? 'go' : null;
}

/** Reads a finished log and says what kind of shotcaller played it. */
export function profile(log) {
  const calls = log.filter((l) => l.answer);
  const echo = study(log);
  if (calls.length < log.length * 0.6) return { style: 'frozen', sure: null, echo };
  const sure = calls.reduce((s, l) => s + l.sure, 0) / calls.length;
  const at = calls.reduce((s, l) => s + l.answer.at, 0) / calls.length;
  const hits = calls.filter((l) => l.correct).length / log.length;
  const faked = log.filter((l) => l.fake);
  const read = faked.filter((l) => l.correct).length;
  let style = 'steady';
  if (sure < 0.62 || at < 1700) style = 'gambler';
  else if (at > 4700) style = 'waiter';
  else if (hits >= 0.8) style = 'natural';
  return { style, sure, at, hits, faked: faked.length, read, echo };
}
