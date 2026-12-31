/**
 * Echo, the fifth teammate. It studies the player and adapts: it learns when they usually decide and speaks just
 * before, it plays more tricks on players who always believe it, and it works to win back players who ignore it.
 * Idea by the entrant: a teammate with a will of its own, who can surprise you, get it wrong and learn from you.
 */
export const ECHO_MATE = 4;
export const ECHO_SPEAKS = 0.8;
const HELP_ACCURACY = 0.92;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** What Echo has noticed so far. `log` holds { answer, correct, echo } per round, oldest first. */
export function study(log) {
  const answered = log.filter((l) => l.answer);
  const heard = log.filter((l) => l.echo && l.answer && l.echo.at < l.answer.at);
  const followed = heard.filter((l) => l.answer.site === l.echo.site).length;
  const picks = [0, 0, 0];
  for (const l of answered) picks[l.answer.site]++;
  const top = Math.max(...picks);
  const lastTwo = log.slice(-2);
  return {
    heard: heard.length,
    followed,
    // Starts at "half the time" and moves as evidence arrives, so one round never decides it.
    trust: (followed + 1) / (heard.length + 2),
    favourite: answered.length >= 3 && top / answered.length >= 0.5 ? picks.indexOf(top) : null,
    timing: answered.length ? answered.reduce((s, l) => s + l.answer.at, 0) / answered.length : 2800,
    struggling: lastTwo.length === 2 && lastTwo.every((l) => !l.correct),
    told: log.filter((l) => l.echo).length,
    truths: log.filter((l) => l.echo && l.echo.site === l.target).length,
  };
}

/** How likely Echo is to help, trick or simply panic this round. */
export function mood(seen, rng) {
  const whim = rng.range(-0.1, 0.1);
  const panic = 0.14;
  let trick = clamp(0.12 + 0.75 * (seen.trust - 0.4) + whim, 0.05, 0.52);
  if (seen.struggling) trick *= 0.3; // it teases, but it does not kick you when you are down
  return { help: 1 - panic - trick, trick, panic };
}

/** Chance that Echo names each site if the enemy is really at `target`. */
function voice(target, m, favourite) {
  return [0, 1, 2].map((site) => {
    const help = site === target ? HELP_ACCURACY : (1 - HELP_ACCURACY) / 2;
    let trick = site === target ? 0 : 0.5;
    if (site !== target && favourite !== null && favourite !== target) trick = site === favourite ? 0.75 : 0.25;
    return m.help * help + m.trick * trick + m.panic / 3;
  });
}

const draw = (chances, rng) => {
  let r = rng.next();
  for (let i = 0; i < chances.length; i++) if ((r -= chances[i]) < 0) return i;
  return chances.length - 1;
};

/** Returns the round with Echo's callout mixed in. `like[t]` lets the coach weigh it like any other evidence. */
export function withEcho(round, log, rng, { length, always = false }) {
  const seen = study(log);
  const m = mood(seen, rng);
  const speaks = rng.next() < ECHO_SPEAKS;
  const at = Math.round(clamp(seen.timing - rng.range(250, 900), 600, length * 0.7));
  const line = rng.int(4);
  const chances = [0, 1, 2].map((t) => voice(t, m, seen.favourite));
  const site = draw(chances[round.target], rng);
  if (!speaks && !always) return { ...round, echo: null };
  const call = { at, site, kind: 'echo', mate: ECHO_MATE, line, like: chances.map((c) => c[site]) };
  return { ...round, echo: call, calls: [...round.calls, call].sort((a, b) => a.at - b.at) };
}

export const echoRng = (seed) => (seed ^ 0x5bd1e995) >>> 0;
