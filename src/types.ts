import { QuestCardKind } from './card';
import { Alignment, CharacterKey } from './character';
import { PlotCardKind } from './plot';
import { Rule } from './rule';

/**
 * Bumped whenever the shape of `GameState` changes incompatibly, so persisted games can be detected and migrated.
 *
 * - 3: quest cards are recorded by kind (`QuestCardKind`) instead of `success: boolean`.
 *
 * The engine still accepts version 2 states (from 2.0 and 2.1) and upgrades them; see `upgradeState`.
 */
export const STATE_VERSION = 3

/**
 * The phase the game is in, i.e. which action it is waiting for.
 *
 * - `teamBuilding`: the leader proposes a team (`proposeTeam`).
 * - `plotDeal`: plot cards (`rule.plotCards`), at the start of a quest: the leader gives the plot cards they drew to
 *   other players, one at a time (`givePlotCard`). See `PlotState.drawn`.
 * - `plotWindow`: plot cards: one player is asked whether to use a plot card now (`usePlot` or `passPlot`), or must
 *   resolve the immediate card just given out (`usePlot`). See `getPlotWindow`.
 * - `teamVote`: every player votes on the proposed team (`voteTeam`).
 * - `watch`: the team was approved and a rogue is in play; the leader gives the watch token to a team member
 *   (`giveWatchToken`). Skipped on the first two quests of a game of five or six.
 * - `quest`: every team member plays a quest card (`playQuestCard`). The Excalibur holder may already make
 *   their decision (`useExcalibur`); it stays secret until the quest resolves.
 * - `excalibur`: every card is in but the Excalibur holder has not decided yet (`useExcalibur`).
 * - `ambush`: every card is in and Excalibur has been used (`rule.ambush` only); the leader sets one team member's
 *   card aside, looking at it (`ambush`). It does not count.
 * - `ladyOfTheLake`: the Lady of the Lake holder examines a player (`useLadyOfTheLake`).
 * - `loyalty`: the player whose loyalty is being checked shows a loyalty card (`showLoyalty`); see
 *   `GameState.pendingLoyaltyCheck`. Its `source` says why: the Lady of the Lake or a plot card.
 * - `recruitment`: good won three quests and the untrustworthy servant is in play; the assassin guesses who he is
 *   (`recruit`) before the assassination.
 * - `assassination`: good won three quests; the assassin — or the recruited untrustworthy servant — names Merlin,
 *   or both good messengers when the messengers are in play (`assassinate`).
 * - `ended`: see `GameState.result`.
 */
export type Stage =
    | "teamBuilding" | "plotDeal" | "plotWindow" | "teamVote" | "watch" | "quest" | "excalibur" | "ambush" | "ladyOfTheLake"
    | "loyalty" | "recruitment" | "assassination" | "ended"

/**
 * A proposed team and the vote on it.
 */
export type Team = {
    readonly leader: number
    readonly members: readonly number[]
    readonly excaliburHolder?: number
    /**
     * The team member the leader gave the watch token to (rogue module), once the team is approved. A rogue holding it
     * may not play his rogue card on this quest. Public.
     */
    readonly watchTokenHolder?: number
    /** One entry per seat: `true` approve, `false` reject, `null` not voted yet. Secret until the vote resolves. */
    readonly votes: readonly (boolean | null)[]
    /** Set once every player has voted; `false` too when the team was approved but then rejected (`rejectedBy`). */
    readonly approved?: boolean
    /**
     * The player who rejected the approved team with The King Returns (plot cards). `approved` is then `false` and
     * the team counts as a rejected proposal. Public.
     */
    readonly rejectedBy?: number
}

/**
 * A quest card played by a team member. Only kept until the quest resolves, then anonymised.
 */
export type QuestCard = {
    readonly player: number
    readonly card: QuestCardKind
}

export type QuestStatus = "pending" | "active" | "succeeded" | "failed"

export type QuestResult = {
    readonly success: boolean
    /**
     * How many fails the result was decided on: the cards that count as fails (see `QUEST_CARDS`), one fewer or one
     * more when the messengers' aid was used (`messengerAid`).
     */
    readonly failCount: number
    /**
     * The revealed cards without seats, in the fixed `QUEST_CARDS` order (successes first), after any Excalibur
     * switch and without the card the ambush set aside. `getLegacyQuestCards` gives the 2.x `boolean[]` reading.
     */
    readonly cards: readonly QuestCardKind[]
    /** Present when the Excalibur holder switched a card. */
    readonly excalibur?: {
        readonly target: number
        /** The target's card before it was switched — known only to the Excalibur holder. */
        readonly originalCard: QuestCardKind
    }
    /** The card the leader set aside (`rule.ambush`): it is not in `cards` and did not count. */
    readonly ambush?: {
        /** The team member whose card it was (public). */
        readonly target: number
        /** The card, after any Excalibur switch — known only to the leader. */
        readonly card: QuestCardKind
    }
    /**
     * The side whose messengers' aid was used on the fifth quest (messenger module): `good` took one fail away, `evil`
     * added one. Absent when neither side had it, when both had it (they cancel out), and when it would have turned
     * the result against the side that had it.
     */
    readonly messengerAid?: Alignment
}

export type Quest = {
    readonly teamSize: number
    readonly failsRequired: number
    readonly status: QuestStatus
    /** Every team proposed for this quest, in order. The last one is the current or approved team. */
    readonly teams: readonly Team[]
    /** Cards played so far by the approved team (secret). Removed once the quest resolves. */
    readonly pendingCards?: readonly QuestCard[]
    /**
     * The Excalibur holder's decision made while cards were still being played: the target's seat, or `null` to
     * decline (secret). Absent while undecided; removed once the quest resolves.
     */
    readonly pendingExcaliburTarget?: number | null
    readonly result?: QuestResult
}

export type LadyOfTheLakeUse = {
    /** Index of the quest after which the Lady of the Lake was used. */
    readonly afterQuest: number
    readonly holder: number
    readonly target: number
    /**
     * The target's alignment at the time — known only to the holder. Classic mode only: with loyalty cards the holder
     * learns what the target showed instead (the `LoyaltyCheck` with `source: "ladyOfTheLake"`).
     */
    readonly alignment?: Alignment
}

export type LadyOfTheLakeState = {
    /** The current holder, who will examine a player after the next eligible quest. */
    readonly holder: number
    readonly uses: readonly LadyOfTheLakeUse[]
}

export type LancelotDeck = {
    /** The shuffled pile; `true` switches the Lancelots' alignments. Unrevealed cards are secret. */
    readonly cards: readonly boolean[]
    /** How many cards from the top have been revealed. */
    readonly revealed: number
}

/**
 * What makes a player show a loyalty card.
 *
 * - `ladyOfTheLake`: the Lady of the Lake in `loyalty` mode.
 * - `areYouTheOne`, `showYourStrength`, `showYourTrueNature`: the immediate plot cards.
 */
export type LoyaltyCheckSource = "ladyOfTheLake" | "areYouTheOne" | "showYourStrength" | "showYourTrueNature"

/**
 * A finished loyalty check: `target` showed `viewer` a loyalty card. Only the two of them know `shown`.
 */
export type LoyaltyCheck = {
    readonly source: LoyaltyCheckSource
    readonly viewer: number
    readonly target: number
    /** The loyalty card the target chose — a lie for the troublemaker, and maybe for the trickster. */
    readonly shown: Alignment
}

/**
 * A loyalty check waiting for the target's card. Public: everyone knows who checks whom.
 */
export type PendingLoyaltyCheck = Omit<LoyaltyCheck, "shown">

/**
 * Something one seat learns at the start of the game besides the visibility rules.
 *
 * - `clericSeesFirstLeader`: the cleric learns the first leader's alignment. The troublemaker shows evil, as he would
 *   any loyalty check, and the trickster shows good (he has no move at night to choose a card with).
 */
export type StartInfo = {
    readonly id: "clericSeesFirstLeader"
    /** The seat who learns it. */
    readonly viewer: number
    /** The seat it is about. */
    readonly seat: number
    readonly alignment: Alignment
}

/**
 * The plot window being asked (`plotWindow` stage): one player at a time is asked about one card.
 */
export type PlotWindow = {
    /**
     * The card that may be used: a held card at its moment, or the immediate card that was just given out (its
     * receiver resolves it, or the leader for `showYourStrength`).
     */
    readonly card: PlotCardKind
    /** The seat being asked now. */
    readonly player: number
    /**
     * The holders still to be asked, in order (from the leader clockwise). One that can no longer use the card when
     * their turn comes is skipped.
     */
    readonly next: readonly number[]
    /** The player must use the card: `passPlot` is refused (`showYourStrength`, `showYourTrueNature`). */
    readonly required: boolean
}

/**
 * Something that happened with plot cards. `quest` is the quest's index and `team` the index in `quests[quest].teams`
 * of the team it belongs to: for draws, gives and uses before the leader proposes, the team about to be proposed.
 *
 * - `draw`: the leader (`player`) drew `cards` at the start of the quest.
 * - `give`: the leader (`player`) gave `card` to `target`.
 * - `use`: `player` used `card`; see `PlotUse`.
 */
export type PlotEvent =
    | { readonly type: "draw"; readonly quest: number; readonly team: number; readonly player: number; readonly cards: readonly PlotCardKind[] }
    | { readonly type: "give"; readonly quest: number; readonly team: number; readonly player: number; readonly card: PlotCardKind; readonly target: number }
    | PlotUse

/**
 * A plot card used by `player`:
 *
 * - `leadToVictory`: `player` became the leader.
 * - `kingReturns`: `player` rejected the approved team (`Team.rejectedBy`).
 * - `weFoundYou`: `target` plays face up; `revealed` is their card once played (public).
 * - `ambush`: `player` looked at `target`'s card: `seen` (secret; after any Excalibur switch).
 * - `restoreYourHonor`: `player` took `targetCard` from `target`.
 * - `areYouTheOne`: `player` examined their neighbour `target`.
 * - `showYourStrength`: the leader `player` showed a loyalty card to `target`.
 * - `showYourTrueNature`: `player` showed a loyalty card to `target`.
 *
 * The loyalty card shown for the last three is in `GameState.loyaltyChecks`, with `source` set to the card.
 */
export type PlotUse = {
    readonly type: "use"
    readonly quest: number
    readonly team: number
    readonly player: number
    readonly card: PlotCardKind
    readonly target?: number
    readonly targetCard?: PlotCardKind
    readonly seen?: QuestCardKind
    readonly revealed?: QuestCardKind
}

/**
 * The plot cards (`rule.plotCards`). Public except the deck's order and what an ambush saw.
 */
export type PlotState = {
    /** The cards not drawn yet, next first (the order is secret). */
    readonly deck: readonly PlotCardKind[]
    /**
     * The cards each seat holds, by seat, in the order received: held cards until used, `charge` for the rest of the
     * game. Public.
     */
    readonly hands: readonly (readonly PlotCardKind[])[]
    /** The cards the leader drew for this quest and has not given out yet (during `plotDeal`). */
    readonly drawn: readonly PlotCardKind[]
    /** Used cards, in order (immediate cards once resolved). */
    readonly discards: readonly PlotCardKind[]
    /** The window being asked, during `plotWindow`. */
    readonly window?: PlotWindow
    /** Set when Lead to Victory was used; no other may be used until the next vote. */
    readonly leadToVictoryUsed?: boolean
    /** Every draw, give and use, in order. */
    readonly events: readonly PlotEvent[]
}

/**
 * The assassin's guess in the recruitment stage.
 */
export type Recruitment = {
    readonly assassin: number
    readonly target: number
    /** Whether the target is the untrustworthy servant. If so he turns evil and performs the assassination. */
    readonly recruited: boolean
}

export type WinReason =
    | "threeQuestsFailed"
    | "teamProposalLimitReached"
    | "merlinAssassinated"
    | "assassinationMissed"
    /** Good won three quests and there is nobody to assassinate (no Merlin in play). */
    | "threeQuestsSucceeded"
    /**
     * A rogue played his rogue card on the third quest his side won, and on an earlier quest too: he wins alone, with
     * no assassination (`GameResult.soloWinner`).
     */
    | "rogueSoloWin"
    /** The assassin named both good messengers instead of Merlin, and got them right. */
    | "messengersAssassinated"
    /** The assassin named both good messengers instead of Merlin, and got at least one wrong. */
    | "messengersMissed"

export type GameResult = {
    /** The side that won; for `rogueSoloWin` the rogue's side, although only the rogue wins (see `getWinners`). */
    readonly winner: Alignment
    readonly reason: WinReason
    /** The rogue who won alone (`rogueSoloWin`). Everyone else lost, his own side included. */
    readonly soloWinner?: number
    /**
     * The winning side's rogue, when his side won after the fifth quest without his own win: a partial victory for
     * him (he still counts among the winners).
     */
    readonly partialWinner?: number
}

/**
 * The complete, serialisable state of a game. It contains secret information (characters, unrevealed cards,
 * pending votes), so keep it on the server and send each player `getPlayerView(state, seat)` instead.
 * Treat it as immutable: `applyAction` always returns a new state.
 */
export type GameState = {
    readonly version: typeof STATE_VERSION
    readonly rule: Rule
    /** The character dealt to each seat. */
    readonly characters: readonly CharacterKey[]
    readonly stage: Stage
    /** The current leader. */
    readonly leader: number
    readonly quests: readonly Quest[]
    readonly lancelotDeck?: LancelotDeck
    readonly ladyOfTheLake?: LadyOfTheLakeState
    /** The loyalty check waiting for its target, during `loyalty`. */
    readonly pendingLoyaltyCheck?: PendingLoyaltyCheck
    /** Finished loyalty checks, in order (secret, see `LoyaltyCheck`). Absent until the first one. */
    readonly loyaltyChecks?: readonly LoyaltyCheck[]
    /** Private start-of-game information (see `StartInfo`). Absent when nobody gets any. */
    readonly startInfo?: readonly StartInfo[]
    /**
     * The seat behind every good message that counted (messenger module), one entry per message, in order. Secret: it
     * tells who the good messengers are. Each good messenger may have two (see `getPlayableCards`).
     */
    readonly goodMessages?: readonly number[]
    /** The revealer, once two quests have failed (public). */
    readonly revealer?: {
        readonly seat: number
        /** Index of the quest whose failure revealed them. */
        readonly afterQuest: number
    }
    readonly recruitment?: Recruitment
    /** The assassination of Merlin. */
    readonly assassination?: {
        readonly assassin: number
        readonly target: number
    }
    /** The assassination of the two good messengers instead (messenger module). */
    readonly messengerAssassination?: {
        readonly assassin: number
        readonly targets: readonly [number, number]
    }
    /** The plot cards, when `rule.plotCards` is on. */
    readonly plot?: PlotState
    readonly result?: GameResult
}

/**
 * A move made by a player. `player` is the seat making the move; the engine checks they are allowed to.
 */
export type GameAction =
    | { readonly type: "proposeTeam"; readonly player: number; readonly members: readonly number[]; readonly excaliburHolder?: number }
    | { readonly type: "voteTeam"; readonly player: number; readonly approve: boolean }
    /** The leader gives the watch token to a member of the approved team (rogue module). */
    | { readonly type: "giveWatchToken"; readonly player: number; readonly target: number }
    /**
     * Give `card`. The 2.x form `success: boolean` is still accepted and means `"success"` / `"fail"`; when both are
     * given they must agree.
     */
    | { readonly type: "playQuestCard"; readonly player: number; readonly card?: QuestCardKind; readonly success?: boolean }
    /**
     * `target: null` declines to use Excalibur. Accepted during `quest` (decided early, kept secret, applied when the
     * last card is played) and during `excalibur`.
     */
    | { readonly type: "useExcalibur"; readonly player: number; readonly target: number | null }
    /** The leader sets aside the card of a team member (`target`, possibly himself) and looks at it (`rule.ambush`). */
    | { readonly type: "ambush"; readonly player: number; readonly target: number }
    | { readonly type: "useLadyOfTheLake"; readonly player: number; readonly target: number }
    /** The target of the pending loyalty check shows a loyalty card; `getShowableLoyalty` lists the ones allowed. */
    | { readonly type: "showLoyalty"; readonly player: number; readonly shown: Alignment }
    /** The leader gives one of the plot cards they drew to another player (`plotDeal`). */
    | { readonly type: "givePlotCard"; readonly player: number; readonly card: PlotCardKind; readonly target: number }
    /**
     * Uses the plot card the window asks about (`plotWindow`). `target` is required except for `leadToVictory` and
     * `kingReturns`; `targetCard` is the card `restoreYourHonor` takes from `target`. See `getPlotTargets`.
     */
    | { readonly type: "usePlot"; readonly player: number; readonly card: PlotCardKind; readonly target?: number; readonly targetCard?: PlotCardKind }
    /** Declines to use a plot card now (`plotWindow`); not allowed when the window is `required`. */
    | { readonly type: "passPlot"; readonly player: number }
    /** The assassin guesses who the untrustworthy servant is. */
    | { readonly type: "recruit"; readonly player: number; readonly target: number }
    /**
     * Give either `target` to name Merlin or, when the messengers are in play, `targets` to name both good messengers
     * (in any order).
     */
    | { readonly type: "assassinate"; readonly player: number; readonly target?: number; readonly targets?: readonly [number, number] }

export type GameActionType = GameAction["type"]

/**
 * An action the game is waiting for, and the seats that may perform it.
 */
export type PendingAction = {
    readonly type: GameActionType
    readonly players: readonly number[]
}

/**
 * Options for `createGame`.
 */
export type CreateGameOptions = {
    /** Seat-by-seat deal; must be a permutation of `rule.characters`. Random when omitted. */
    readonly characters?: readonly CharacterKey[]
    /** The first leader's seat. Random when omitted. */
    readonly firstLeader?: number
    /**
     * The plot deck, top first (`rule.plotCards`); must be a permutation of `getPlotDeck(numberOfPlayers)`. Shuffled
     * when omitted.
     */
    readonly plotDeck?: readonly PlotCardKind[]
    /** Random source for dealing, the first leader and the Lancelot and plot decks. Defaults to Web Crypto. */
    readonly random?: () => number
}
