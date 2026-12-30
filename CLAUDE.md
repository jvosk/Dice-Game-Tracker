# Marbles Tracker

Score tracker for Mississippi Marbles, played with physical dice. One phone, shared by the table.

`docs/SPEC.md` is the specification. If its sections disagree, the "Rule decisions" table wins.
If a rule is missing or ambiguous, ask; do not invent one.

## Commands
- `npm test`: rules tests (Vitest)
- `npm run e2e`: screen tests at both phone sizes (Playwright)
- `npm run check`: types, rules and screens. Run before every commit.

## Decisions
- Scores, turn state and stats are only ever derived by replaying the event log. Never store a score.
- The log is append-only. Undo adds an event that refers to the event it undoes.
- One exception: merging two saved players rewrites who sat where (`name` and `person`) in every saved game. It never touches presses or scores.
- A setting change is an event too, and never rescores earlier turns.
- Old games keep their results. If a change would make a saved game replay differently or be refused, raise `RULES_VERSION` and keep the old behaviour for lower versions. Never edit `tests/unit/rules/saved/`.
- Rules code lives in `src/rules/` and must not import Preact or touch the DOM.
- Target phone: Galaxy S21 Ultra, Chrome, portrait, fullscreen.
- Read numpad keys from `event.code`, never `event.key`.
- No server, accounts or secrets.
