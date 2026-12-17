# Avalon Core

[English](./README.md) · [简体中文](./README.zh-CN.md)

A framework-agnostic TypeScript game engine for *The Resistance: Avalon*. It deals the characters, runs team building, votes, quests, Lady of the Lake (classic or with loyalty cards), Excalibur, the Lancelot variants, the Big Box characters, sorcerers and rogues, and the assassination, decides who wins — and tells each player only what they are allowed to know. The UI and networking are up to you.

- **Package**: `@avalon-app/core`
- **License**: MIT
- **Node**: >= 22 (the published code is ES2019 and runs in browsers and mini-game runtimes too)

## Installation

```bash
npm install @avalon-app/core
# or
pnpm add @avalon-app/core
```

## Features

- **Rule presets for 5–12 players** (11 and 12 players with Lancelot only), plus validation for hand-built rules.
- **Pure, immutable reducer**: `applyAction(state, action)` returns a new state. An illegal move throws an `AvalonError` and changes nothing.
- **Self-contained, JSON-serialisable state**: the game keeps its own copy of the rule, so it can be stored, sent over the network and restored as-is.
- **The engine enforces the rules**: every move names the acting seat, and the engine checks that this seat may act now (leader, voter, team member, Excalibur or Lady of the Lake holder, the player whose loyalty is checked, assassin), plays only the quest cards its character allows (`getPlayableCards`) and shows only the loyalty cards it may (`getShowableLoyalty`).
- **Per-player views**: `getPlayerView(state, seat)` hides other players' characters, pending votes, who played which quest card, the loyalty cards shown to others, and the private results of Lady of the Lake and Excalibur.
- **Optional modules**: Lady of the Lake (classic, or with the Big Box loyalty cards), Excalibur, three Lancelot variants, early assassination.
- **Big Box characters**: all seven that join on their own — the cleric, the untrustworthy servant (with the recruitment stage), the lunatic, the brute, the revealer, the trickster and the troublemaker (who may / must lie when their loyalty is checked) — and the sorcerer and rogue modules (magic cards; rogue cards, the watch token and the rogues' solo wins). `withCharacters` swaps them into a preset. The messenger module and the plot cards follow in later releases.
- **Injectable randomness**: unpredictable by default (Web Crypto), seedable for tests and replays.

## Quick Start

```typescript
import { applyAction, createGame, createRule, getPendingActions, getPlayerView } from "@avalon-app/core";

const rule = createRule(7, { ladyOfTheLake: true });
let game = createGame(rule); // characters and first leader are random

// The leader proposes a team.
game = applyAction(game, { type: "proposeTeam", player: game.leader, members: [0, 1] });

// Every player votes, in any order.
for (let player = 0; player < rule.numberOfPlayers; player++) {
  game = applyAction(game, { type: "voteTeam", player, approve: true });
}

// The team members play their quest cards.
game = applyAction(game, { type: "playQuestCard", player: 0, card: "success" });
game = applyAction(game, { type: "playQuestCard", player: 1, card: "success" });

getPendingActions(game); // [{ type: "proposeTeam", players: [<next leader>] }]
getPlayerView(game, 3);  // everything seat 3 may know — send this to their client
```

## Recommended Architecture

The full `GameState` contains secrets (every character, unrevealed Lancelot cards, votes in progress), so keep it on the server (or the host device) and never send it to players.

```typescript
import { applyAction, getPlayerView, isAvalonError, GameAction } from "@avalon-app/core";

function onPlayerMove(seat: number, move: GameAction) {
  try {
    // Always use the authenticated seat, never one sent by the client.
    state = applyAction(state, { ...move, player: seat });
  } catch (error) {
    if (isAvalonError(error)) return reply(seat, { error: error.code, details: error.details });
    throw error;
  }
  save(JSON.stringify(state));
  players.forEach(p => send(p.seat, getPlayerView(state, p.seat)));
  spectators.forEach(s => send(s, getPlayerView(state)));
}
```

Persisted games carry `state.version`. The engine reads the current `STATE_VERSION` (3) and version 2, saved by 2.0 and 2.1: `applyAction` and `getPlayerView` upgrade a version 2 state on the fly, and `upgradeState(state)` does it explicitly when you read state fields yourself.

## Game Flow

| Stage | Waiting for | Who |
| --- | --- | --- |
| `teamBuilding` | `proposeTeam` | the leader |
| `teamVote` | `voteTeam` | every player, once |
| `watch` | `giveWatchToken` | the leader, once the team is approved, when a rogue is in play (not on the first two quests with 5–6 players) |
| `quest` | `playQuestCard` (and an early `useExcalibur`) | every team member, once (the Excalibur holder may already decide) |
| `excalibur` | `useExcalibur` | the Excalibur holder, only if they had not decided by the time the last card was played |
| `ladyOfTheLake` | `useLadyOfTheLake` | the Lady of the Lake holder |
| `loyalty` | `showLoyalty` | the player whose loyalty is checked (the Lady of the Lake's target, with loyalty cards) |
| `recruitment` | `recruit` | the assassin, when the untrustworthy servant is in play |
| `assassination` | `assassinate` | the assassin, or the untrustworthy servant once recruited |
| `ended` | — | see `state.result` |

```
teamBuilding ─► teamVote ─┬─ approved ─► (watch) ─► quest ─► (excalibur) ─► quest resolved
      ▲                   │                                                       │
      └── next leader ◄───┴─ rejected  (proposal limit reached ─► ended, evil wins)
                                                                                  │
      a rogue's second rogue card on his side's third win ──────────────────────► ended, the rogue wins alone
      3 quests failed ──────────────────────────────────────────────────────────► ended, evil wins
      3 quests succeeded ─► (recruitment) ─► assassination ─► ended (Merlin hit: evil wins · missed: good wins)
      otherwise ─► (ladyOfTheLake (─► loyalty) after quests 2–4) ─► next quest, next leader ─► teamBuilding
```

`getPendingActions(state)` lists what the game is waiting for and which seats may do it.

## Actions

Every action has a `type` and the acting `player` (seat).

| Action | Fields | Notes |
| --- | --- | --- |
| `proposeTeam` | `members`, `excaliburHolder?` | Distinct seats, exactly the quest's team size. With Excalibur, the leader must give it to another team member. |
| `voteTeam` | `approve` | The team is approved by a strict majority, once every player has voted. |
| `giveWatchToken` | `target` | The leader gives the watch token to a member of the approved team (the leader too, if on it). See [Sorcerers and Rogues](#sorcerers-and-rogues). |
| `playQuestCard` | `card` | A card the seat may play (see [Quest Cards](#quest-cards)). The 2.x form `success: true / false` still works and means `"success"` / `"fail"`. |
| `useExcalibur` | `target` (seat or `null`) | The holder switches another team member's card, or declines with `null`. They may decide during `quest` while the cards are being played: the decision stays secret and is applied as the last card comes in, skipping the `excalibur` stage. |
| `useLadyOfTheLake` | `target` | Not the holder or a former holder. The target becomes the next holder — with loyalty cards, once they have shown one (`showLoyalty`). |
| `showLoyalty` | `shown` (`"good"` / `"evil"`) | The checked player shows a loyalty card: one from `getShowableLoyalty` (see [Loyalty Checks](#loyalty-checks)). |
| `recruit` | `target` | The assassin guesses who the untrustworthy servant is. If right, he turns evil and assassinates instead of the assassin. |
| `assassinate` | `target` | Hitting Merlin wins for evil, missing wins for good. |

## Queries

| Function | Returns |
| --- | --- |
| `getPendingActions(state)` | The actions the game waits for and who may perform them. |
| `getPlayerView(state, seat?)` | What one seat (or a spectator) may know. |
| `getCurrentQuest(state)` / `getCurrentQuestIndex(state)` | The quest being played (or `undefined` / `-1`). |
| `getCurrentTeam(state)` | The team being voted on, receiving the watch token or on the quest. |
| `getScore(state)` | `{ succeeded, failed }`. |
| `getAlignment(state, seat)` | The seat's current alignment (Lancelots may switch; a recruited untrustworthy servant is evil). |
| `areLancelotsSwitched(state)` | Whether the Lancelots are currently swapped. |
| `getPlayableCards(state, seat)` | The cards the seat may play now — empty unless it is on the team and has not played. The engine checks `playQuestCard` against the same list. |
| `getShowableLoyalty(state, seat)` | The loyalty cards the seat may show now — empty unless its loyalty is being checked. The engine checks `showLoyalty` against the same list. |
| `getWinners(state)` | The seats that won, once the game has ended — only the rogue after his solo win. Use it to record wins rather than comparing alignments yourself. |
| `getRogueTokens(stateOrView)` | `{ rogueSuccess, rogueFail }`: how many quests show each rogue card. Works on a `PlayerView` too. |
| `getLadyOfTheLakeMode(rule)` | `"classic"`, `"loyalty"` or `undefined` (no Lady of the Lake); `true` reads as `"classic"`. |
| `getLegacyQuestCards(result)` | A quest result's cards read as 2.x booleans (see [Upgrading from 2.1](#upgrading-from-21)). |
| `getSeatsOf(state, character)` / `getAssassinSeat(state)` | Seat lookups. `getAssassinSeat` is the recruited untrustworthy servant's seat once he has been recruited. |

## Rules

`createRule(numberOfPlayers, options?)` returns a fresh rule object:

| Option | Default | Meaning |
| --- | --- | --- |
| `lancelot` | — | `"rule1"`, `"rule2"` or `"rule3"` (see below); uses the Lancelot presets (7–12 players). |
| `ladyOfTheLake` | `false` | Lady of the Lake, used after quests 2, 3 and 4. It starts with the player on the first leader's right. `true` or `"classic"`: the holder learns the target's alignment. `"loyalty"`: the target shows a loyalty card instead (see [Loyalty Checks](#loyalty-checks)); required with the trickster or troublemaker. |
| `excalibur` | `false` | Excalibur. |
| `allowEarlyAssassination` | `false` | The assassin may assassinate at any time, not only after good wins three quests. |

`getSupportedPlayerCounts({ lancelot? })` lists the presets. To customise a rule, spread it and pass it to `createGame`, which validates it (`validateRule` does the same on its own):

```typescript
const rule = { ...createRule(8), teamProposalLimit: { scope: "game", max: 15 } } satisfies Rule;
```

| Rule field | Meaning |
| --- | --- |
| `characters` | The characters in play (public); `createGame` deals them. |
| `assassin` | The evil character who assassinates (Morgana in the 10-player Lancelot preset). |
| `quests` | 5 × `{ teamSize, failsRequired }`. |
| `teamProposalLimit` | `{ scope: "quest", max: 5 }` is the classic rule: the 5th rejected team in a quest makes evil win. `scope: "game"` counts proposals across the whole game. |
| `visibility` | What characters learn about each other at the start (see below). |

### Lancelot Variants

| Variant | Behaviour |
| --- | --- |
| `rule1` | 5 shuffled cards (2 switch / 3 no-switch). From the third quest on, a card is revealed **every time a team-building phase starts**, re-proposals after a rejected vote included. Once all 5 are revealed there are no more switches. |
| `rule2` | 7 shuffled cards (2 switch / 5 no-switch), the top 5 used. A card is revealed as each quest starts, from the first. |
| `rule3` | The Lancelots never switch, but see each other at the start. |

### Big Box Characters

| Character | Alignment | Ability |
| --- | --- | --- |
| `cleric` | good | Learns the first leader's alignment at the start (`PlayerView.startInfo`). |
| `untrustworthyServant` | good | Appears evil to Merlin and knows the assassin. After good wins three quests the assassin may recruit him (`recruit`); if found, he turns evil and assassinates. |
| `lunatic` | evil | Must play a fail card on every quest. |
| `brute` | evil | May only play fail cards on the first three quests. |
| `revealer` | evil | Is revealed to everyone once two quests have failed (`PlayerView.revealer`). |
| `trickster` | evil | May show either loyalty card when his loyalty is checked. If he is the first leader, the cleric sees him as good. |
| `troublemaker` | good | Must show the evil loyalty card when his loyalty is checked — to the cleric too, if he is the first leader. |
| `sorcererGood`, `sorcererEvil` | good, evil | May play magic cards; the evil sorcerer never plays fail (sorcerer module, see below). |
| `rogueGood`, `rogueEvil` | good, evil | May play their rogue card, and may win alone (rogue module, see below). Nobody knows the evil rogue, nor he anyone. |

The rulebook recommends the first five from 7 players, and the trickster and troublemaker for games that check loyalty; the engine enforces neither. Add them to a preset with `withCharacters`, which keeps the number of good and evil players and updates the visibility rules:

```typescript
withCharacters(createRule(8), { add: ["cleric", "lunatic"] });                       // replaces a loyal servant and the minion
withCharacters(createRule(7), { add: ["untrustworthyServant", "lunatic"], remove: ["loyalServant", "oberon"] });
withCharacters(createRule(8, { ladyOfTheLake: "loyalty" }), { add: ["trickster", "troublemaker"] });
withCharacters(createRule(8), { add: ["sorcererGood", "sorcererEvil"], sorcererEvilHidden: true });
withCharacters(createRule(8), { add: ["rogueGood", "rogueEvil"] });                // or just one rogue
```

Without `remove`, each evil character replaces a minion and each good one a loyal servant. Set `assassin` before adding the untrustworthy servant, since he is shown `rule.assassin`. With the trickster or troublemaker in play, a Lady of the Lake must use loyalty cards: `validateRule` (and so `withCharacters` and `createGame`) rejects `ladyOfTheLake: true` or `"classic"` with `details.reason` `"ladyOfTheLakeMode"`.

### Loyalty Checks

In the Big Box edition a checked player is handed the two loyalty cards and shows the checker one of them. With `ladyOfTheLake: "loyalty"`:

1. The holder picks a target (`useLadyOfTheLake`); the game enters `loyalty` and records `state.pendingLoyaltyCheck` `{ source: "ladyOfTheLake", viewer, target }`.
2. The target shows a card (`showLoyalty`). `getShowableLoyalty` (and `PlayerView.showableLoyalty`) lists what they may show: their current alignment (Lancelots as switched), the opposite one for the troublemaker, either for the trickster.
3. The result is appended to `state.loyaltyChecks` as `{ source, viewer, target, shown }`, the target receives the Lady of the Lake and the next quest starts. The Lady's own record (`ladyOfTheLake.uses`) has no `alignment` in this mode.

Everyone knows who checks whom; only the viewer and the target see `shown`, until the game ends. A player who has held the Lady of the Lake still cannot be examined.

The cleric's start-of-game check is a loyalty check too: a troublemaker first leader shows evil, and a trickster first leader, who has no move at night to choose a card with, shows good.

### Sorcerers and Rogues

**Sorcerers** (`sorcererGood`, `sorcererEvil`, always both — `validateRule` rejects one alone with `details.reason` `"sorcererCharacters"`): both may play `magic` instead of `success`; the evil sorcerer may not play `fail`. An odd number of magic cards reverses a quest's result (one fail + one magic succeeds; one fail + two magic fails; one magic alone fails). The optional rule where the evil sorcerer does not reveal himself is `withCharacters(rule, { add: [...], sorcererEvilHidden: true })`: he stays out of what `evilSeesEvil` shows, but still sees his team, and Merlin still sees him.

**Rogues** (`rogueGood`, `rogueEvil`, one or both):

- The good rogue may play `rogueSuccess` (counts as a success), the evil rogue `rogueFail` (counts as a fail), besides what their side may play.
- **Watch token**: once a team is approved the game enters `watch`, and the leader gives the token to a team member (`giveWatchToken`); a rogue holding it may not play his rogue card on that quest. Not used on the first two quests with five or six players. The holder is public (`team.watchTokenHolder`).
- **Rogue tokens**: every quest whose revealed cards include a rogue card leaves a token; `getRogueTokens` counts them.
- **Solo win**: when the third quest a rogue's side wins includes his rogue card and he played it on an earlier quest too, he wins alone at once — no recruitment or assassination. `result` is `{ winner: <his side>, reason: "rogueSoloWin", soloWinner: <seat> }`, and only he is a winner: his own side loses too.
- **Partial victory**: when a rogue's side wins after the fifth quest and he did not win alone, `result.partialWinner` is his seat. He still counts among the winners.

`getWinners(state)` applies all of this. Rogues and sorcerers may be combined with each other and with the other characters.

### Quest Cards

Quest cards are recorded by kind (`QuestCardKind`). `QUEST_CARDS` says how each one counts:

| Card | Counts as | Played by |
| --- | --- | --- |
| `success` | success | everyone but the lunatic |
| `fail` | fail | evil players (the brute only on quests 1–3) |
| `rogueSuccess`, `rogueFail` | success, fail | the good rogue, the evil rogue — not while holding the watch token |
| `magic` | neither; an odd number reverses the result | both sorcerers |
| `goodMessage`, `evilMessage` | success, fail | reserved for the messenger module |

A quest fails when at least `failsRequired` cards count as fails; an odd number of magic cards then reverses the result. `QuestResult.cards` lists the cards in the `QUEST_CARDS` order, so it never tells who played what.

Excalibur swaps the target's card for a standard card that counts the other way: a card that counts as a success (`rogueSuccess` included) becomes `fail`, one that counts as a fail becomes `success`, and `magic` becomes `success`, which cancels its reversal. A rogue card switched this way leaves no rogue token. `excalibur.originalCard` keeps the card that was played.

### Visibility Rules

| `id` | Viewers | They see |
| --- | --- | --- |
| `merlinSeesEvil` | Merlin | Morgana, Assassin, Oberon, Minions, evil Lancelot (not Mordred); with `withCharacters`, also the lunatic, brute, revealer, trickster, evil sorcerer and untrustworthy servant (not the evil rogue) |
| `percivalSeesMerlinAndMorgana` | Percival | Merlin and Morgana, without knowing which is which |
| `evilSeesEvil` | Morgana, Assassin, Mordred, Minions (and the lunatic, brute, revealer, trickster, evil sorcerer) | each other and the evil Lancelot (identified as such); not Oberon, the untrustworthy servant or the evil rogue, nor a hidden evil sorcerer (`sorcererEvilHidden`) |
| `lancelotsSeeEachOther` | both Lancelots (`rule3` only) | each other |
| `untrustworthyServantSeesAssassin` | the untrustworthy servant (added by `withCharacters`) | the character in `rule.assassin` |

Use the `id` to localise the hint you show.

## Player Views

`getPlayerView(state, seat)` contains the viewer's own character and current alignment, `knownPlayers` from the visibility rules, and the public game: rule, stage, leader, quests, Lancelot cards revealed so far, Lady of the Lake uses, results and `pendingActions`. In particular:

- Team votes are shown once everyone has voted; until then only `voted` (who has voted) is shown.
- Quest cards are never tied to players: while a quest is being played only `playedBy` is shown; the result lists the cards without seats.
- The card switched by Excalibur (`originalCard`) and the alignment seen by the Lady of the Lake are only shown to the player who used them. Lady of the Lake results become public when the game ends.
- An Excalibur decision made during `quest` is only shown to the holder (`pendingExcaliburTarget`); other players cannot tell whether the holder has decided.
- Every character is revealed in `players` once the game has ended.
- With early assassination enabled, only the assassin is told they may assassinate.
- `playableCards` lists the cards the viewer may play while they have one to play; `startInfo` holds the cleric's knowledge of the first leader's alignment, for the cleric only.
- `showableLoyalty` lists the loyalty cards the viewer may show while their loyalty is checked. `pendingLoyaltyCheck` (who checks whom) is public; in `loyaltyChecks`, `shown` is only given to the check's viewer and target, and to everyone once the game has ended.
- The revealer (`revealer`) and the assassin's recruitment guess (`recruitment`) are public.
- The watch token holder (`teams[i].watchTokenHolder`) is public; so are the rogue cards in quest results (`getRogueTokens(view)`).
- `result` carries `soloWinner` and `partialWinner` when a rogue won alone or partially.

Omit `seat` for a spectator view.

## Randomness

`createGame(rule, options?)` accepts:

| Option | Meaning |
| --- | --- |
| `characters` | Seat-by-seat deal; must be a permutation of `rule.characters`. |
| `firstLeader` | The first leader's seat. |
| `random` | A `() => number` in `[0, 1)` used for dealing, the first leader and the Lancelot deck. Defaults to Web Crypto (falls back to `Math.random`). Pass a seeded generator for reproducible games. |

## Error Handling

Every invalid call throws an `AvalonError` with a stable `code` and optional `details`. Match on `code`, not on `message`. Use `isAvalonError(error)` rather than `instanceof` if the package might be loaded twice (CommonJS and ESM).

| Code | Thrown when |
| --- | --- |
| `INVALID_RULE` | A rule is inconsistent; `details.reason` says why. |
| `UNSUPPORTED_PLAYER_COUNT` | `createRule` has no preset for the player count / Lancelot combination. |
| `INVALID_CHARACTERS` | `createGame`'s `characters` is not a permutation of `rule.characters`. |
| `INVALID_FIRST_LEADER` | `createGame`'s `firstLeader` is not a seat. |
| `INVALID_STATE` | The state is missing, or its version is neither `STATE_VERSION` nor 2. |
| `UNKNOWN_ACTION` | The action `type` is unknown. |
| `INVALID_STAGE` | The action is not allowed in the current stage (`details.expected`, `details.actual`). |
| `INVALID_PLAYER` | The acting seat (or the seat passed to a query) does not exist. |
| `PLAYER_CANNOT_ACT` | That seat may not perform this action now (`details.allowed`). |
| `ALREADY_ACTED` | The player has already voted, played a card or made their Excalibur decision. |
| `INVALID_VOTE` | A vote, or a quest card given as `success`, is not a boolean. |
| `INVALID_TEAM_SIZE` | The team does not have the quest's team size. |
| `INVALID_TEAM_MEMBER` | A team member is not a seat. |
| `DUPLICATE_TEAM_MEMBER` | A seat appears twice in the team. |
| `GOOD_MUST_SUCCEED` | A good player tried to play a fail card. |
| `INVALID_QUEST_CARD` | `card` is not a `QuestCardKind`, or `card` and `success` disagree. |
| `CARD_NOT_PLAYABLE` | The seat may not play that card on this quest (`details.playable`). |
| `INVALID_WATCH_TOKEN_TARGET` | The watch token's target is not a member of the team. |
| `EXCALIBUR_DISABLED` | An Excalibur holder was given, or `useExcalibur` sent, in a game without Excalibur. |
| `EXCALIBUR_HOLDER_REQUIRED` | Excalibur is in play but the proposal names no holder. |
| `INVALID_EXCALIBUR_HOLDER` | The holder is not a team member, or is the leader. |
| `INVALID_EXCALIBUR_TARGET` | The target is not another team member. |
| `INVALID_LADY_OF_THE_LAKE_TARGET` | The target is not a seat, or is the holder or a former holder. |
| `INVALID_LOYALTY_CARD` | `shown` is not `"good"` or `"evil"`. |
| `LOYALTY_CARD_NOT_SHOWABLE` | The seat may not show that loyalty card (`details.showable`). |
| `INVALID_RECRUITMENT_TARGET` | The target is not a seat, or is the assassin. |
| `INVALID_ASSASSINATION_TARGET` | The target is not a seat, or is the assassin. |

## Upgrading from 2.3

Games and rules saved by 2.3 (and earlier) play on unchanged: `STATE_VERSION` is still 3 and every new field is optional. What is new, and may need a case in exhaustive code:

| Where | 2.4 |
| --- | --- |
| `CharacterKey` | `sorcererGood`, `sorcererEvil`, `rogueGood`, `rogueEvil` |
| `Stage`, `GameAction` | stage `watch`, action `giveWatchToken` |
| `Team`, `TeamView` | `watchTokenHolder?` |
| `WinReason`, `GameResult` | `rogueSoloWin`; `soloWinner?`, `partialWinner?` |
| `CharacterChanges` | `sorcererEvilHidden?` |
| Queries | `getWinners`, `getRogueTokens` |

Excalibur now switches every kind of card (see [Quest Cards](#quest-cards)); before, only `success` and `fail` could be played.

## Upgrading from 2.2

Games and rules saved by 2.2 (and 2.1) play on unchanged; `STATE_VERSION` is still 3, and `ladyOfTheLake: true` still means the classic Lady of the Lake. A few types are wider:

| 2.2 | 2.3 |
| --- | --- |
| `Rule.ladyOfTheLake: boolean` | `boolean \| "classic" \| "loyalty"`; read it with `getLadyOfTheLakeMode(rule)` |
| `LadyOfTheLakeUse.alignment: Alignment` | optional: absent with loyalty cards, where the result is a `LoyaltyCheck` |
| `Stage`, `GameAction` | new stage `loyalty` and action `showLoyalty` |

A `switch` over every `Stage` or action type needs the new case.

## Upgrading from 2.1

2.2 records quest cards by kind, which changes a few shapes. Games saved by 2.1 keep working (see [Recommended Architecture](#recommended-architecture)).

| 2.1 | 2.2 |
| --- | --- |
| `STATE_VERSION` 2 | 3; version 2 states are still read and upgraded (`upgradeState`) |
| `QuestResult.cards: boolean[]` (also in `QuestView`) | `QuestCardKind[]`; `getLegacyQuestCards(result)` returns the old `boolean[]`, identical for standard games |
| `excalibur.originalCard: boolean` | `QuestCardKind` (`"success"` / `"fail"`) |
| `QuestCard { player, success }` (`pendingCards`) | `QuestCard { player, card }` |
| `playQuestCard { success }` | `playQuestCard { card }`; `success` is still accepted |

Switch code that reads `cards` to `getLegacyQuestCards` (or to the kinds) before upgrading.

## Migrating from 1.x

2.0 is a redesign. The engine is now a pure reducer with per-player moves, so the integration changes more than the names.

| 1.x | 2.0 |
| --- | --- |
| `DefaultRuleForNumberOfPlayer(n, lancelot)`, then `rule.hasLadyOfTheLake = true` / `rule.enableExcalibur = true` | `createRule(n, { lancelot, ladyOfTheLake, excalibur })` |
| `SupportNumberOfPlayer(hasLancelot)` | `getSupportedPlayerCounts({ lancelot })` |
| `CreateAvalon(rule, customCharacters, firstLeader)` | `createGame(rule, { characters, firstLeader, random })` |
| Functions mutate `game` and need `rule` on every call | `state = applyAction(state, action)`; the rule lives in `state.rule` |
| `UpdateRecentTeamMember` + `SetExcalibur` | `proposeTeam` with `members` and `excaliburHolder` |
| `UpdateRecentTeamVote(game, rule, votes)` | one `voteTeam` per player |
| `UpdateRecentQuestVote(game, rule, votes, excaliburTarget)` | one `playQuestCard` per team member; the holder's `useExcalibur` may come before or after the cards |
| `SetNextLadyOfTheLake(game, rule, seat)` | `useLadyOfTheLake` by the holder; the result is recorded in `state.ladyOfTheLake.uses` |
| `ChangeToAssassinate` + `Assassinate` | `assassinate`; early assassination needs `allowEarlyAssassination` |
| `RecentTeam(game)` | `getCurrentTeam(state)` |
| `game.players[i].key` / `.alignment` | `state.characters[i]` / `getAlignment(state, i)` |
| `game.result: "goodWin" \| "evilWin"` | `state.result: { winner: "good" \| "evil", reason }` |
| Stages `team` / `quest` / `ladyOfTheLake` / `assassinate` / `end` | `teamBuilding` + `teamVote` / `quest` + `excalibur` / `ladyOfTheLake` / `assassination` / `ended` |
| `lancelot_good` / `lancelot_evil` | `lancelotGood` / `lancelotEvil` |
| `numberOfPlayer`, `numberOfMembers`, `needTwoFailure` | `numberOfPlayers`, `teamSize`, `failsRequired` |
| `quest.team: { mode: "each" \| "whole", maxCountOfSummonTeam }` | `teamProposalLimit: { scope: "quest" \| "game", max }` |
| `characterVisibilitiesRules[].title` (Chinese) | `visibility[].id` |
| `Characters` (array), `TAvalon`, `TRule`, … | `CHARACTERS` (record), `GameState`, `Rule`, … |

Behaviour that changed:

- Good players can no longer play fail cards.
- With Excalibur, the leader must give it to a team member, and the engine applies the switch. The holder may decide while the cards are being played.
- Custom characters must be a permutation of the rule's characters.
- Quest results keep the cards without seats; send players `getPlayerView` rather than the state.
- Lady of the Lake records the alignment the holder saw, which stays correct if a Lancelot switches later.

## Scripts

```bash
pnpm install
pnpm test       # Jest
pnpm typecheck  # tsc --noEmit
pnpm build      # tsup (cjs + esm + d.ts)
```

## Project Layout

```
src/
  index.ts      # public exports
  rule.ts       # presets, createRule, withCharacters, validateRule, visibility rules
  character.ts  # character catalogue
  card.ts       # quest card kinds and how they are counted
  game.ts       # createGame
  actions.ts    # applyAction: every move and its validation
  selectors.ts  # read-only queries
  view.ts       # per-player views
  internal.ts   # shared state transitions
  types.ts      # state and action types
  upgrade.ts    # upgradeState for states saved by older versions
  random.ts     # random sources and shuffling
  error.ts      # AvalonError
tests/          # Jest specs
```

## License

[MIT](./LICENSE) © Heng Yin
