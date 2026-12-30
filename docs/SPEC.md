# Mississippi Marbles score tracker: specification

Dec 29, 2026 · @Josh V

## Recommendation

Build a tap-as-you-keep tracker for Mississippi Marbles as a single-page web app. It keeps the score; the players police the rules.

- **Default rules:** 700 to open, 11,000 or more to win, stealing on.
- **Input:** one key per meld, on screen or on a wireless numpad.
- **Only physically impossible input is refused; game rules are not enforced, apart from the tiebreak Bank button and stealing or riding an opening turn**. Undo fixes mistakes.
- **Core design choice:** store an event log and derive scores from it, so undo and stealing stay consistent.

## Recommended ruleset groups

Mississippi Marbles is the standard preset. Exact target + Welfare is the other one built so far. The MVP scope lists what can be edited.

| Setting | Mississippi Marbles default |
| --- | --- |
| Open with | 700 in one turn |
| Win | 11,000 or more, then the final round; highest score wins |
| Single 1, single 5 | 100, 50 |
| Three 1s | 500 |
| Other triples | 100 × face |
| Four, five, six of a kind | Doubling: each extra die doubles the triple (6s: 1,200, 2,400, 4,800) |
| Other options for four or more | Fixed 1,000 / 3,000 / 5,000 (editable); linear, adding the triple value per die |
| Straight | 2,000 |
| Special combinations | Three pairs on, at 1,500. Two triples (2,500), four of a kind + pair (1,500) and full house (1,500) are off. Each has its own switch and points; single pairs never score |
| Four 2s | Score wiped to zero in regular play; elimination in a tiebreak (can be switched off) |
| Open again after a wipe | Required (editable) |
| Target mode | Threshold (or Exact, with Welfare) |
| Final round | On (editable). Hidden under an exact target, which never has one |
| Leftover dice | Steal (or None, or Ride) |
| Steal an opening turn | No (editable) |
| Mercy rule | After 3 turns (editable) |
| Ties | Cut-throat (default) or casual. Decides ties for highest, and ties for lowest under an exact target |
| Three-bust penalty | Off |

The Exact target + Welfare preset sets exactly 10,000 to win, 500 to open and leftover dice to None. It keeps the table’s dice values and four 2s rule.

Presets for later (Exact / Welfare is built):

| Setting | Quick | Standard | High Stakes | Exact / Welfare |
| --- | --- | --- | --- | --- |
| Target | 5,000 | 10,000 | 10,000 | 10,000 exact |
| Open with | 0 | 500 | 500 | 500 |
| Endgame | Final round | Final round | Final round | First exact |
| Leftover dice | Off | Off | Ride, both keep points | Off |
| Special | None | None | Optional +1,000 bonus | Overshoot goes to lowest |

### What the app calculates

- Meld values, turn total, dice left and hot dice.
- Four 2s: when the wipe is on, clear the score (regular play) or eliminate the player (tiebreak).
- Steals: a banked steal removes the previous player’s turn points; a bust leaves them.
- Final round: starts once a winning score is banked and survives the next player’s choice. Each other player then gets one turn, and the last bank can still be stolen.
- Winner: with a final-round ending, the highest score after it; a tie for highest goes to the tiebreak setting (cut-throat plays off, casual shares the win). With the final round off, the first to bank the target or more wins, once the next player has passed up or busted any steal. Under an exact target, the first to land exactly on the target wins at once, with no final round or tiebreak.
- Welfare: a bank that goes over the target leaves the scorer’s total alone and gives the turn’s points to the lowest player.

### What the players police

- The 700 opening. Any bank is treated as valid.
- Who may steal, including the optional mercy rule.
- Going over an exact target: if the highest score that a throw allows would go over, the player must take it, bank and pass the points on. Otherwise they may keep any of the scoring dice, at least one, and throw the rest again.

## Tracker design

The tracker is tap-as-you-keep only: each meld is keyed as it is set aside, and the app does the adding.

### A turn

1. The app shows whose turn it is, their score and any pool that can be stolen with its dice count.
2. To steal, press Steal (`+`) first. To start fresh, key the first meld.
3. Key each meld. Next (`+`) between throws is optional.
4. Press Bank or Bust. The app updates scores and moves to the next player. If the last final-round turn is banked, the next player can press Steal (+) and play on, or Pass. Until Steal is pressed, the Bust button reads Pass. A pass ends the game and is logged as a pass, not a bust.

### Leftover dice

The third button of the top row depends on the setting. Under Steal or Ride it reads Steal or Ride until the turn’s first press, then Next. Under None it is always Next, greyed out when it can’t be pressed.

### Going over an exact target

As soon as a turn’s total would go over, a warning says by how much and who gets the points, and the Bank button turns amber with the same amount. Bank still works in one tap; if the scorer has to pick between tied players, it opens a list of their names first, with Cancel. Undo reverses the bank and the gift together.

### Four 2s

With the wipe on, `2` then `*` applies it at once, then holds the turn. Press Bust to move on, or Undo if it was a mistake. With the wipe off, the same keys score four of a kind.

### Special combinations

Three pairs, two triples, four of a kind + pair, and full house share one button. What it does depends on how many are switched on:

- **None:** it stays in place, greyed out.
- **One:** it shows that combination and scores it in one tap.
- **Two or more:** it reads Special and opens a list over the keys, with each combination’s points and Cancel. Any that need more dice than are left are greyed out; if that is all of them, so is Special.

### Impossible input and Undo

The app refuses input that can’t physically happen. Touch buttons are greyed out; a numpad press shows a short error message.

- A meld needing more dice than are left, or a special combination that is switched off.
- `*` anywhere but directly after a triple or another `*`, or when that triple used the last die.
- `+` as the first press with nothing to steal, or twice in a row.
- Bank before the player has keyed a scoring meld, or straight after Next.
- After four 2s with the wipe on, anything except Bust or Undo.

Game rules are still left to the players, with two exceptions: in a tiebreak, Bank stays greyed out until the turn total beats the high score, and in regular play an opening turn can’t be stolen or ridden unless the setting allows it. Each Undo reverses the latest applied event, including a player removal, across turns if pressed repeatedly. Refused input is not logged.

### Stealing and edits during a game

- If all dice scored before the bank, the stealer gets all six.
- Removing a player keeps any live pool for the next player. Reordering is not supported.
- If reopening after a wipe is off, a wiped player stays on the board and their turn count continues.

### Screen

| Area | Shows |
| --- | --- |
| Header | Player, banked score, points to open or to win |
| Turn | Turn total, dice left, melds keyed, pool being stolen |
| Standings | All scores, who is on the board, final round status. Two columns from six players |
| Live chart | Each player’s line, in the colour beside their name in the standings. No busts or steals; gifted points are dotted. It zooms to the highest score so far, and shows the target line once someone is three quarters of the way there; tap it for the full chart |
| Last action | The most recent event, so a wrong key is easy to spot |
| Hints | Hot dice, mercy steal available, opening turn (can’t be stolen) |

Hints are information only; only the impossible-input checks block a key.

### Tiebreak screen

| Area | Shows |
| --- | --- |
| Banner | Tiebreak, high score to beat and who holds it |
| Players | Tied players in seat order, each marked in or out |
| Turn | Turn total, dice left, points still needed to beat the high score |
| Actions | Meld buttons, Steal when a pool exists, Bank, Bust, Undo |
| Result | Winner, or all tied names under the casual setting |

Under the cut-throat setting, only the players tied for highest after the final round play off. The high score starts at zero. Play starts with the first tied player in seat order after whoever took the last turn or pass. If the game’s last turn was banked, that player may steal it, unless it was their own; otherwise they start fresh. A steal adds to the tiebreak score only; no game score changes. Bank stays greyed out until the turn total beats the high score, and Bust concedes.

### Phone buttons

| Left | Middle | Right |
| --- | --- | --- |
| 1 | 5 | Steal / → (next throw) |
| 111 | 222 | 333 |
| 444 | 555 | 666 |
| Straight | 3 pairs, or Special | +die |
| Undo | Bust | Bank |

The wireless numpad is optional and does the same actions; see the keying section. The chart and settings open from the standings area, away from the scoring buttons.

### Recorded for stats

Every key is saved with its time. That gives banks, busts, points lost, steals tried and won, and dice left. Per-throw figures are reliable only when Next was pressed.

### Later: shorthand totals toggle

A setup option could accept one total per turn, where `4` then ½ means 450. It would add a turn-total event to the same log, with no dice detail and no automatic four-2s wipe.

## Score chart

Plot banked score by turn number, one solid line per player, with busts as an optional overlay.

| Event | Display |
| --- | --- |
| Banked turn | Solid line to the new score, with a dot |
| Bust | Faded dashed stub from the last score, sized to the whole turn total including any stolen pool, ending in ✕; solid line stays flat |
| Stolen turn | The earlier player’s gain drops back; faded dashed stub marked as stolen |
| Banked steal | Diamond marker on the gain |
| Tiebreak turns | Tied players only: their lines extend past the last turn. Each point is the game-end score plus that turn’s total, not a running sum. Banks are solid; a bust is a dashed stub from the last point. Example from 11,700: banks of 700 and 1,450 plot at 12,400 and 13,150, then a bust on 850 draws a stub to 12,550. Tiebreak points never drop back, even when stolen. |
| Four 2s wipe | Solid drop to zero with a distinct marker |
| Bank over an exact target | Faded dashed stub sized to the whole turn total, ending in an open triangle; solid line stays flat. Hidden with busts |
| Gifted points | Dotted line up from the receiver’s latest turn to a square halfway to their next one. Several gifts in one gap are spread evenly |
| Target | Horizontal reference line |

- A “Show busts” switch defaults to on.
- Tapping a name highlights that player and fades the rest, which matters on a 6" screen.
- Turn number means each player’s own turn count, so lines align by round. Skipped or late turns leave gaps.

## Saved players

Everyone who plays is saved on the phone. Setup and the in-game settings offer the saved names to tap; a new name is typed once.

- Each player in a game’s log carries a lasting person id beside their place in that game. Games from before the list are matched by name.
- The first time, the list is made from the names in the saved games.
- “Edit saved players” on the setup screen changes a name, stops offering it for new games, or merges two names that are the same person.
- A merge is permanent, and asks first. The old name is replaced in every saved game and removed from the list, and a new person can use it later. Presses and scores don’t change. A game that can’t be opened is left alone.
- A name typed for the first time and then corrected, removed or undone isn’t kept, unless that person has played. Someone removed from a game has played in it only if they took a turn.
- Someone who isn’t in any saved game can be deleted.
- Changing a name doesn’t change past games, which show the name used at the time.

## Match history

Lists every game saved on the phone, newest first, with its result, players and start time. It opens from the setup, result and settings screens. The game being played is left out until it ends or is replaced.

Opening a game shows its rules, scores, score chart and a turn-by-turn log. Nothing can be changed, and an unfinished game can’t be resumed. Swiping an unfinished game left in the list shows a Delete button, which removes it for good; a finished one can’t be deleted.

- The log lists each turn’s kept dice, result and the score straight after it, with who points were stolen from or given to. Changes to settings and players appear between the turns. Undone presses are left out.
- A game that can’t be replayed is still listed, but can’t be opened. It stays stored.

### Export and import

Both are on the match history screen. Export saves every game, including the one being played, and the saved players to one file in the phone’s downloads. Import adds a file’s games and players to the ones on the phone.

- A deleted game comes back if a file that still has it is imported.
- Importing never removes a press saved on the phone. A game that is already here is skipped, so importing a file twice adds nothing the second time.
- If the file’s copy of a game is the same game with more presses, the extra presses are added. Copies that differ only in players’ names are the same game, and the phone’s names are kept. If the presses differ, the phone’s copy is kept and the app says so.
- Players already on the phone stay as they are. A new player whose name is taken here is counted as that person, unless the two have played each other: then the new one gets a number after their name.
- A player who was merged into someone here doesn’t come back from an older backup, unless it has games of theirs that aren’t on the phone.
- If the file, or any game in it, can’t be opened, nothing is imported.
- A saved game that can’t be opened is left out of the file, and the app says so.

## Stats

Opens from Match history. Nothing is saved for it: every figure is worked out from the finished games when the screen opens.

- **Everyone:** games, win rate, average bank and bust rate, with whoever has played most first. Below them, the number of games and their average length, leaving out any wait of more than 10 minutes.
- **One player:** tap a row for win rate, average bank and bust rate game by game, with a line through the average of the latest 10 games. Tap a chart, or use the arrows, to read one game.
- **Steals and gifts:** points stolen, lost to steals, given and received, as an average for each game. A game counts only if its settings allowed steals, or gifts, during at least one turn. With no such game, the figures aren’t shown.
- **Luck:** how often the player’s throws bust, compared with the odds for the number of dice thrown under that game’s settings. Within one standard deviation is “About even”.
- **Skill:** how often the player made the choice more likely to win, out of the choices that mattered: to bank or throw again, and to steal (or ride) or start fresh. It is an estimate, under the settings in force for each turn.

| Topic | How it is counted |
| --- | --- |
| Unfinished games | Left out |
| Tiebreak turns | Left out, except for who won |
| Shared win | A win for each |
| Average bank | Only points from the player’s own throws that turn, without any stolen or ridden. Having them stolen later doesn’t lower it. A bank that goes over an exact target isn’t counted |
| Four 2s | A turn, but not a bust |
| Place handed over by a rename | The game and all its turns count for whoever holds the place at the end |
| Removed players | The game doesn’t count for them |
| Games for luck and skill | Only those where Next was pressed between throws. After hot dice it isn’t needed, since all six are thrown. A game is left out if over a tenth of the throws that can be checked show that it was missed |
| Chance of winning | Worked out in `src/rules/winChance.ts`. For every score, how likely a player who wants to finish soon is to reach the target in each number of turns. Those are raced against each other, with the last turns, exact target, gifts, wipes and opening score that the settings call for. With stealing on, every later bank may be stolen: the next player tries if what they gain and what the holder loses make it worthwhile, and a lead taken in the very last turn may be stolen straight back |
| Choices that mattered | Those where the options were at least 1 percentage point apart in chance of winning. Closer calls aren’t rated |
| Banking when the next player may steal or ride | They are expected to whenever it makes them more likely to win, and to succeed unless their first throw busts |
| When a steal is rated | Only if the opening and mercy rules allow it, whether or not the player took it |
| Choices left out of skill | Before there are enough points to open, once an exact target is reached or passed, in a tiebreak, and the last chance to steal after the final round |

## Tap-as-you-keep keying

Give each meld its own key, identified by what was kept rather than by points. Score and dice count then stay exact, including hot dice, with no key between throws.

### Keys

| Action | Dice used | Numpad key |
| --- | --- | --- |
| Triple 1 to 6 | 3 | `1` to `6` |
| Single 1 | 1 | `0` |
| Single 5 | 1 | `.` |
| Extra matching die | 1 | `*` |
| Straight | 6 | `7` |
| Special combination: three pairs, two triples, four of a kind + pair | 6 | `8` |
| Special combination: full house | 5 | `8` |
| Next throw; as first press, steal | 0 | `+` |
| Undo | – | `/` |
| Bank, Bust | – | Enter, `-` |

The phone shows the same actions as labelled buttons. Each `*` adds a matching die to a triple, scored by the doubling, fixed or linear setting. `8` does what the special combinations button does.

## MVP

The MVP is a static, offline-capable web page with no server or accounts.

| Area | In the MVP | Later |
| --- | --- | --- |
| Setup | Saved players, order, target, and a Game settings screen with every rule | Saved groups |
| Presets | Mississippi Marbles, Exact target + Welfare; editable target, target mode, final round, leftover dice, opening score, meld values, wipe, reopening, mercy turns, tiebreak type | Quick, Standard, High Stakes |
| Input | Meld keys on screen and numpad, `+`, Undo, refusal of impossible input | Shorthand totals toggle |
| Rules | Scoring, hot dice, wipes, steal chains, final round, tiebreak | Bust penalty |
| Screen | Player, turn total, dice left, standings, last action, tiebreak |  |
| Game editing | Rename, add, remove | Manual score edits (TBD) |
| Stats | Score chart with busts, match history, player stats with luck and skill | Timing inference |

Save timestamps and `+` presses from the start, so later analysis works on early games.

### Build order

1. Rules engine: replay the event log into scores, turn and dice left, with tests.
2. Touch screen: setup, scoring, tiebreak screen, undo, autosave.
3. Numpad: read physical key codes, so Num Lock and regional decimal keys don’t matter.
4. Chart and in-game settings.
5. Offline install and keeping the screen awake, served over HTTPS.

### Tests that must pass

- `1` then `*` scores four 1s as 1,000, using 4 dice.
- `6` then `*` `*` scores 2,400 doubling, 3,000 fixed, 1,800 linear.
- `2` then `*` with the wipe on clears the score; only Bust or Undo is then accepted. With it off, the keys score four of a kind.
- Using all six dice resets the count to six.
- A special combination scores its own points only while it is switched on. A full house uses five dice; the others use six.
- A game saved before the special combinations settings replays to the same scores, with only three pairs on.
- With three dice left, a triple followed by `*` is refused, as is a straight.
- Repeated Undo walks back across turns, after which a refused key can be accepted.
- B steals from A and banks: A gets nothing. C then steals from B and banks: B gets nothing. If C busts, B keeps the pool.
- A winning bank that is stolen does not start the final round.
- A busted steal, or a fresh start by the next player, starts it, and that turn is that player’s last.
- The last final-round bank can be stolen; a pass or bust ends the game, and a pass is not counted as a bust.
- In a tiebreak, the first player can start fresh or steal, and no game score changes.
- In a tiebreak, four 2s eliminates without wiping the score. Tiebreak chart points are the game-end score plus that turn’s total.
- A tiebreak ends when one player is left.
- The highest score after the final round wins. A tie for highest starts a cut-throat tiebreak among only those players, or is shared under casual.
- A wipe resets only that player’s turns-on-board count.
- Removing a player leaves a live pool available.
- Undo after a steal restores both players, and Undo restores a removed player.
- Games saved under every earlier rules version replay to the same scores and winners.
- Reloading mid-turn restores the same state.
- Exporting and importing on another phone gives identical games. A refused import changes nothing.

## Draft scoping prompt

```
Build the MVP of a score tracker for Mississippi Marbles, a six-dice
push-your-luck game played with physical dice. It is a static, offline-capable,
single-page mobile web app for 2+ players sharing one ~6" phone, with an
optional wireless numpad. No dice rolling, camera, server or accounts.

The attached document is the specification. Use these sections:
- Rule decisions: authoritative if sections disagree.
- Recommended ruleset groups: the Mississippi Marbles table and what the app
  calculates or leaves to players. Ignore the presets for later.
- Tracker design: turn flow, screens, phone buttons, input checks, Undo,
  stealing, adding, renaming and removing players, and tiebreak.
- Tap-as-you-keep keying: the Keys table.
- Score chart.
- MVP: scope, build order and tests.
Ignore the shorthand totals toggle. The Reference tab is background only.

Data: append-only event log with timestamps; derive all scores and stats from
it. Keep room for a future shorthand-total entry event.

Refuse physically impossible input, but do not enforce game rules, apart from
greying out Bank in a tiebreak until the high score is beaten.
```

## Rule decisions

| Topic | Default |
| --- | --- |
| Opening turn | Can’t be stolen in regular play by default, and the app refuses Steal. A setting allows it; the player it is stolen from must then open again. If the game’s last bank was an opening turn that can’t be stolen, the game ends at once |
| Steal result | Banked: previous player gets nothing. Bust: previous player keeps the turn |
| Steal chains | Continue until a fresh start or bust |
| All dice used before a bank | Stealer gets all six |
| Impossible input | Refused; game rules are not enforced, except tiebreak Bank and stealing or riding an opening turn |
| Bank after Next | Refused until the new throw scores; otherwise it is a bust |
| Final round | Starts when a winning score is banked and kept |
| Winner | Highest score after the final round; a tie for highest goes to the tiebreak setting |
| Last final-round turn | Can be stolen: next in seat order steals (+) or passes (Pass, on the Bust key; not counted as a bust); ends at the first pass or bust |
| Tiebreak | Cut-throat (default): beat the high score or be out, stealing allowed. Casual: shared win |
| First tiebreak turn | High score is zero; start fresh, or steal the bank left at game end, opening turn or not, if not their own. Nothing to steal if the last player busted |
| Tiebreak order | Seat order, starting after whoever took the last turn or pass |
| Tiebreak high score | Must be strictly beaten |
| Tiebreak stealing | Only from the turn just before; after a bust, start fresh |
| Tiebreak and game scores | Unchanged, including when stealing |
| Four 2s | Wipes in regular play, eliminates in a tiebreak; Bust or Undo to move on |
| Four 2s in a special combination | Never wipes by itself; whether to key it as the combination or as four 2s is the players’ call |
| Two triples | While its special combination is off, enter as two triples |
| Special combinations | Each is switched on or off, with its own points. Only three pairs is on by default |
| Extra die after a special combination | Refused; `*` only follows a triple |
| Steal before opening | Never, except by the mercy rule |
| Mercy rule | Unopened or wiped player may steal once the previous player has been on the board 3 turns (editable) |
| Turns counted for mercy | Previous player’s turns after their opening turn, busts included |
| Mercy stealer’s opening | Carried points count toward 700; if banked, can’t be stolen |
| Opening again after a wipe | Required (editable); counts as an opening turn and resets only that player’s count |
| Wipe with reopening off | Stays on board; count continues |
| Four 2s during a steal | Previous player keeps the turn |
| Busted steal on the chart | Stub shows the whole turn total |
| Tiebreak turns on the chart | Tied players’ lines extend: game-end score plus that turn’s total |
| Undo in the event log | Recorded as its own event that refers to the event it undoes; replay skips the undone event |
| Setting changes during a game | Never rescore earlier turns; a change made mid-turn applies from the next turn; players who want a rescore start a new game |
| Target lowered during a game | The final round starts only when someone next banks a winning score and keeps it |
| Target raised during the final round | The final round carries on |
| Rules version | Saved in each game’s start event. Games without one are version 1. A game from a newer version than the app knows is not opened |
| Saved game format | One packed text per game, described in `src/pack.ts`; scores are still only worked out by replaying it |
| Backup file | JSON with a format version and each game’s packed text and the saved players, described in `src/backup.ts`. No scores |
| Rules changes and old games | Old games keep the results they had, even when the change fixes a scoring bug. The old behaviour is kept for games with a lower version |
| Manual score edit | Not in the MVP; when added, puts the player on the board |
| Removing a player | Live pool stays; reordering not supported |
| Removing the current player mid-turn | Their keyed melds are discarded; the pool stays, even if they had started fresh |
| Removing down to one player | That player wins; Undo reverts it |
| Removing a player with a winning score in the final round | If nobody left has a winning score, regular play resumes |
| Four, five, six of a kind | Doubling; fixed or linear as options |
| Players | 2 to 10 |
| Same name twice | Each saved name is one person, in any capitals, so two people need different names. In games from before the player list, a name always counts as the same person |
| Merging two names | Permanent: one name replaces the other in every saved game. Two people who have played in the same game can’t be merged |
| Renaming during a game | Hands the place to whoever has that name, adding them to the list if they are new. Correcting a saved name is done in the player list |
| Late joiner | Starts at zero, must open, joins at the end of the order; not allowed once the final round starts |
| Failed openings and bust streak (later) | Don’t count (advanced toggle) |
| Penalty below zero (later) | Not allowed (advanced toggle) |
| Final round setting | Only for a threshold target. An exact target never has a final round |
| Threshold with the final round off | The first to bank the target or more wins. If the next player may steal that bank, they steal (+) or pass first: a pass or a busted steal ends the game, and a banked steal keeps it going, or puts the stealer in the same position if they reach the target. If it can’t be stolen, the game ends at once |
| Exact target | The first to bank exactly the target wins at once, with no final round or tiebreak |
| Bank over an exact target (Welfare) | The scorer’s total stays put. The lowest player gets the whole turn total |
| Welfare, tie for lowest | Cut-throat: the scorer picks one player, who gets the full points. Casual: split evenly, each share rounded down to the nearest 50 |
| Welfare, scorer is lowest or tied for lowest | Nobody gets the points |
| Welfare gift lands exactly on the target | That player wins at once. If a split puts several there, they share the win |
| Welfare gift would go over the target | Nobody gets the points. In a split, this is judged on each share |
| Welfare gift to a player who hasn’t opened | They get the points and count as opened |
| Throw that could go over an exact target | The highest score must be kept and banked. The players police it; stats assume it |
| After a bank that goes over | Nothing to steal or ride |
| Banked steal that goes over | If anyone can get the Welfare points, they do, and the player stolen from gets nothing. If nobody can, the steal fails like a bust and that player keeps the turn. The lowest player is found with the stolen points already taken away |
| Leftover dice | None, Ride or Steal |
| Riding | The rider starts from the last bank’s points and dice left. Banked: both players keep their points. Bust: the rider gets nothing |
| Riding an opening turn | Refused by default, in regular play. A setting allows it |
| Riding and the final round | A winning bank starts the final round at once, and the last turn can’t be ridden |
| Target mode or final round setting changed during the final round | The final round carries on |
| Games saved before these settings | Play on with a final round and stealing, and with three pairs as the only special combination |

# Reference: how the family varies

These are folk games, so the same name can mean different rules at different tables. Treat names as preset labels and every rule as a setting. Related names include Dix Mille, Ten Thousand, Greed, Hot Dice, Squelch, Zilch and Zonk ([Wikipedia: Farkle](https://en.wikipedia.org/wiki/Farkle)).

## Dice scoring

| Combination | Common value | Variants seen |
| --- | --- | --- |
| Single 1 / single 5 | 100 / 50 | Single 5s don’t score |
| Three 1s | 1,000 | 300 (Pocket Farkel), 500 (Mississippi Marbles) |
| Three 2s to 6s | face × 100 | Largely stable |
| Four, five, six of a kind | No single standard | Add, double or fixed values; six of a kind may win outright |
| Three pairs | 1,500 | 500 to 2,000, or not scored |
| Straight 1–6 | 1,500 | 1,000 to 3,000, or not scored |
| Other melds | Not scored | Two triples, full house, short straight, four of a kind plus pair |
| No scoring dice on six | Bust | 500 points |

Sources: [Wikipedia: Farkle](https://en.wikipedia.org/wiki/Farkle), [Dice Game Depot](https://dicegamedepot.com/farkle-rules/), [Mississippi Marbles write-up](https://abitdicey.blogspot.com/2012/02/mississippi-marbles.html?m=1).

## Turn and game rules

| Rule | Variants seen |
| --- | --- |
| Target | 5,000, 10,000, 11,000, 20,000 |
| Opening threshold | None, 350, 400, 500, 600, [650](https://dice.pixelcards.ca/), 700, 750, 1,000 |
| Minimum every turn | None, 300 or 350 |
| Endgame | One last turn each; immediate win; [exact total](https://lcs.lethsd.ab.ca/download/440700) |
| Overshoot in exact play | Turn is void, or its points go to the lowest player ([Welfare](https://dicegamedepot.com/farkle-rules/)) |
| Hot dice | May reroll; must reroll (as in [boxed Greed](https://www.geekyhobbies.com/greed-rules/)) |
| Repeated busts | Three in a row costs 500 or 1,000 |
| Disaster roll | Four 2s voids the turn, or wipes the whole score |
| Ending in 50 | Some [5000 rules](https://play.google.com/store/apps/details?id=com.frederic.the5000&hl=en_US) force another roll |

## Riding and stealing

| Variant | What the next player gets | What the previous player loses |
| --- | --- | --- |
| [High stakes / ride](https://en.wikipedia.org/wiki/Farkle) | Previous turn total plus new points, if they score | Nothing |
| [Cut-throat](https://abitdicey.blogspot.com/2012/02/mississippi-marbles.html?m=1) | Leftover dice and previous points | The points, only if the steal succeeds |
| [High-stakes bonus](https://dicegamedepot.com/farkle-rules/) | Extra 1,000 for scoring on the first leftover throw | Nothing |
| [Threshold pass](https://dice.pixelcards.ca/) | Leftovers and total, only after a turn over 1,000 | Not stated |
| [Take from a bust](https://en.wikipedia.org/wiki/Farkle) | A busted player’s turn total | Already lost |

Names are inconsistent: [one source](https://abitdicey.blogspot.com/2012/02/mississippi-marbles.html?m=1) uses another name for riding, letting the next player build on the dice without taking the earlier points. Label options by effect, not by nickname.

Out of scope: Cosmic Wimpout uses [five special cubes](https://en.wikipedia.org/wiki/Cosmic_Wimpout), and boxed Greed uses [lettered dice](https://www.geekyhobbies.com/greed-rules/).

Mississippi Marbles sources disagree. A [listing](https://boardgamegeek.com/boardgame/16008/mississippi-marbles) gives 700 to open and 11,000 to win. One [player’s rules](http://mississippimarbles.blogspot.com/2015/06/game-rules.html) need exactly 15,000 and score six of a kind as 5,000; [another](https://abitdicey.blogspot.com/2012/02/mississippi-marbles.html?m=1) says 6,000.
