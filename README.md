# Call it

A booth game about the hardest job in a five-player team: deciding.

Five teammates shout where they think the enemy is going. Some saw it, some heard it, some are guessing, and from round 4 the enemy fakes. You pick A, B or C. Every second you wait costs points. A wrong call is worth nothing.

One teammate is different. Echo, in blue, studies you: it learns when you usually decide and speaks just before. Believe it every time and it starts to play tricks. Ignore it and it works to win you back.

If you are about to lose, you can stake everything on one last call.

A match is 12 rounds and takes about 75 seconds. With the last chance included, it can never run longer than two minutes.

## Run it

Open `dist/call-it.html` in any current browser. That one file, under 100 KB, is the whole game: no server, no network, no fonts or sounds to load.

For development:

```bash
npm start
```

Then open http://localhost:4173/src/. Node 20 or newer is the only requirement; there are no packages to install.

| Command | What it does |
| --- | --- |
| `npm test` | Rules, scoring, storage, translations and a 1,500-match soak test |
| `npm run calibrate` | Plays thousands of matches with simple bots to check the balance |
| `npm run build` | Writes the single-file game to `dist/` |

## At the booth

- **Solo:** `1` `2` `3`, the arrow keys, a mouse or a touch screen.
- **Duel:** two people on one keyboard, `A S D` against `J K L`. You see that your rival has called, never what.
- **Beat the coach:** the coach plays the odds. Staff can replace it with a recorded run, so visitors play the same rounds a pro or a host just played.
- **Leaderboard on a second monitor:** Staff settings, "Open leaderboard window". It updates live and works without Wi-Fi, because both windows share the browser's own storage.
- **Between players:** results return to the start screen after 30 seconds without input, and a match nobody is playing ends by itself.
- **Staff settings:** event name, main colour, prize score, language (English or Spanish), sound, score export, clear today's board.

## Why it is a real skill

Each callout has a fixed chance of being right: 90% if someone sees the enemy, 62% if they hear them, 42% if they guess. With three sites, blind luck is 33%. The game computes the exact probability of each site from everything said so far, including the chance of a fake. The results screen uses it to tell you how sure the evidence was when you called.

`npm run calibrate` checks that good judgement pays. Averages over 2,000 matches, with 420 ms of reaction time added:

| Strategy | Score | Right out of 12 |
| --- | ---: | ---: |
| Repeat the first voice | 4,484 | 4.7 |
| Majority after 3 seconds | 5,343 | 7.4 |
| Wait until the end | 5,476 | 10.3 |
| Trust the first eyewitness, but not early in fake rounds | 7,620 | 10.4 |
| Coach (calls at about 78% certainty) | 8,288 | 10.6 |

Echo really adapts. A player who always believes it hears the truth 50% of the time and averages 5,063 points. One who never listens hears the truth 62% of the time.

The last chance is a real gamble. In solo, winning multiplies the score by 1.5, so it pays off if you are right more than 67% of the time. A perfect reader is right 74% of the time, and the first voice 48%.

## How it is built

`src/model.js` holds the rules and the probability model. `src/echo.js` is the teammate that learns. `src/match.js` runs a match with no screen and no timers, which is why it can be tested thousands of times. `src/board.js` draws the colour panels and everything on them, `src/ink.js` draws the marker lettering stroke by stroke, and `src/main.js` connects them.

Claude, an AI model working as a coding agent, proposed the original concept and wrote the code. The entrant came up with Echo, wrote its lines, invented the last chance and asked for the bold look.
