# How an AI agent and WebStorm built Call it

Claude, an AI model, proposed the concept and wrote this game as a coding agent. It wrote the first playable version on its own, then connected to WebStorm 2026.3.2 through the IDE's built-in MCP server to review and clean up the code. This is what each part did.

## Simulation before pixels

The rules came first, with no screen. Simple bots then played thousands of matches. The first version was a bad game: repeating the first voice you heard earned about 80% of the coach's score, so luck beat judgement. Changing how reliable early callouts are, and how fast points drain, brought that down to about 55%. Only then did the agent draw anything.

## What WebStorm found

The first inspection covered 16 files and returned 42 findings. Some were noise, such as Node globals the IDE did not recognise. Others were worth fixing:

- An import nobody used.
- Three CSS custom properties with no default value.
- A promise that could fail with nobody listening, in the code that wakes up the sound.
- Player objects with no declared type, which made five correct assignments look like mistakes.

On the 13 files that were inspected again after the redesign, findings went from 31 to 10. None of the 10 was a bug. The test suite also ran inside the IDE, with every test passing.

## The rename that a text search would have broken

The lettering is drawn from a table of strokes called `G`, and one of its entries is the letter G. The agent asked WebStorm to rename `G` to `GLYPHS`. The IDE refused, because the name matched both the table and the letter, and listed the two candidates. The agent picked the table. All its uses changed and the letter stayed. A find and replace would have erased a letter from the alphabet.

## What the human brought

The first version worked, but every teammate was a voice with a number behind it. The entrant changed that with three ideas, given in their own words:

- **A teammate with a will of its own.** They asked for one who learns from the player, spots patterns, makes mistakes and can surprise you. That is Echo. The agent turned it into rules: Echo tracks when you decide, how often you believe it and which site you favour.
- **Real lines.** Echo says what the entrant and their friends shout when they play, such as "¡TE LO DIJE, SABÍA QUE IBA A PASAR!" It says that one only when it was right and you ignored it.
- **The last chance.** They wanted one round where a losing player can risk everything. The agent's first attempt was too easy: a perfect reader won it 86% of the time. Making it shorter and removing eyewitnesses brought that down to 74%, so it is a real gamble.

They also asked for a more eye-catching look, which turned a plain whiteboard into three full-height colour panels.
