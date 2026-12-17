import { switchQuestCard } from './card';
import type { DraftState } from './internal';
import type { GameState, PlotWindow } from './types';

/**
 * The kinds of plot card (plot card module, `rule.plotCards`). Plot cards are public: everyone sees who holds which.
 *
 * Received and resolved at once (`timing: "immediate"`), then discarded:
 * - `areYouTheOne`: the receiver may examine a neighbour, who shows them a loyalty card.
 * - `showYourStrength`: the leader must show a loyalty card to another player of their choice.
 * - `showYourTrueNature`: the receiver must show a loyalty card to another player of their choice.
 *
 * Held until used at their moment (`timing: "held"`), then discarded:
 * - `leadToVictory`: before the leader acts, the holder becomes the leader.
 * - `kingReturns`: after a team is approved, the holder rejects it; it counts as a rejected proposal.
 * - `weFoundYou`: before the team plays, the holder makes a team member play their quest card face up.
 * - `ambush`: once the cards are in (after Excalibur), the holder looks at a team member's card.
 * - `restoreYourHonor`: after the leader has dealt a quest's plot cards, the holder takes a plot card from another
 *   player.
 *
 * Kept for the rest of the game (`timing: "permanent"`):
 * - `charge`: the holder shows their vote before the others vote. The app runs this; the engine only records who
 *   holds it.
 */
export type PlotCardKind =
    | "areYouTheOne" | "showYourStrength" | "showYourTrueNature"
    | "kingReturns" | "ambush" | "leadToVictory" | "weFoundYou" | "restoreYourHonor"
    | "charge"

export type PlotCardTiming = "immediate" | "held" | "permanent"

/**
 * Every kind of plot card: when it is used, and how many copies are in the deck with five or six players and with
 * seven or more. The key order is the order `getPlotDeck` lists them in.
 */
export const PLOT_CARDS = {
    areYouTheOne: { timing: "immediate", copies: { fiveToSix: 0, sevenPlus: 2 } },
    showYourStrength: { timing: "immediate", copies: { fiveToSix: 0, sevenPlus: 1 } },
    showYourTrueNature: { timing: "immediate", copies: { fiveToSix: 0, sevenPlus: 1 } },
    kingReturns: { timing: "held", copies: { fiveToSix: 1, sevenPlus: 3 } },
    ambush: { timing: "held", copies: { fiveToSix: 2, sevenPlus: 2 } },
    leadToVictory: { timing: "held", copies: { fiveToSix: 2, sevenPlus: 2 } },
    weFoundYou: { timing: "held", copies: { fiveToSix: 0, sevenPlus: 1 } },
    restoreYourHonor: { timing: "held", copies: { fiveToSix: 1, sevenPlus: 1 } },
    charge: { timing: "permanent", copies: { fiveToSix: 1, sevenPlus: 2 } },
} as const satisfies Record<PlotCardKind, { readonly timing: PlotCardTiming; readonly copies: { readonly fiveToSix: number; readonly sevenPlus: number } }>

const PLOT_CARD_ORDER = Object.keys(PLOT_CARDS) as PlotCardKind[]

/** The plot card module needs five players or more. */
export const PLOT_CARDS_MIN_PLAYERS = 5

/**
 * Checks whether a value is a known plot card kind.
 */
export const isPlotCardKind = (value: unknown): value is PlotCardKind => {
    return typeof value === "string" && Object.prototype.hasOwnProperty.call(PLOT_CARDS, value)
}

/**
 * The plot cards in play for a player count, unshuffled, in `PLOT_CARDS` order: 7 cards with five or six players
 * (only held cards and `charge`), all 15 with seven or more.
 */
export const getPlotDeck = (numberOfPlayers: number): PlotCardKind[] => {
    const column = numberOfPlayers <= 6 ? "fiveToSix" : "sevenPlus"
    return PLOT_CARD_ORDER.flatMap(card => Array.from({ length: PLOT_CARDS[card].copies[column] }, () => card))
}

/**
 * How many plot cards the leader draws at the start of each quest: 1 with five or six players, 2 with seven or
 * eight, 3 with nine or more. Five quests never need more cards than the deck holds.
 */
export const getPlotDrawCount = (numberOfPlayers: number): number => {
    return numberOfPlayers <= 6 ? 1 : numberOfPlayers <= 8 ? 2 : 3
}

// ---------------------------------------------------------------------------------------------------------------
// Engine internals below: not exported from the package. This module must not import `internal` or `selectors` at
// run time (they import it).

const clockwiseFrom = (first: number, numberOfPlayers: number) => {
    return Array.from({ length: numberOfPlayers }, (_, i) => (first + i) % numberOfPlayers)
}

const activeQuestIndex = (state: GameState) => state.quests.findIndex(quest => quest.status === "active")

/** The uses of a card on the active quest. */
const usesOnActiveQuest = (state: GameState, card: PlotCardKind) => {
    const questIndex = activeQuestIndex(state)
    return (state.plot?.events ?? []).filter(event => event.type === "use" && event.card === card && event.quest === questIndex)
}

/** The team members made to play face up (`weFoundYou`) on the active quest. */
export const getFaceUpPlayers = (state: GameState): number[] => {
    return usesOnActiveQuest(state, "weFoundYou").flatMap(event => event.type === "use" && event.target !== undefined ? [event.target] : [])
}

/**
 * The seats a plot card may be used on by `seat` now, in seat order. Empty for cards used without a target
 * (`leadToVictory`, `kingReturns`, `charge`) and when the card has no target left.
 */
export const getPlotTargetsFor = (state: GameState, seat: number, card: PlotCardKind): number[] => {
    const numberOfPlayers = state.characters.length
    const others = state.characters.map((_, other) => other).filter(other => other !== seat)
    const quest = state.quests[activeQuestIndex(state)]
    const team = quest?.teams[quest.teams.length - 1]
    switch (card) {
        case "areYouTheOne":
            return [...new Set([(seat + numberOfPlayers - 1) % numberOfPlayers, (seat + 1) % numberOfPlayers])].sort((a, b) => a - b)
        case "showYourStrength":
        case "showYourTrueNature":
            return others
        case "restoreYourHonor":
            return others.filter(other => (state.plot?.hands[other].length ?? 0) > 0)
        case "weFoundYou": {
            const faceUp = getFaceUpPlayers(state)
            return team ? team.members.filter(member => member !== seat && !faceUp.includes(member)).sort((a, b) => a - b) : []
        }
        case "ambush": {
            const faceUp = getFaceUpPlayers(state)
            const examined = usesOnActiveQuest(state, "ambush").flatMap(event => event.type === "use" && event.target !== undefined ? [event.target] : [])
            return team ? team.members.filter(member => member !== seat && !faceUp.includes(member) && !examined.includes(member)).sort((a, b) => a - b) : []
        }
        default:
            return []
    }
}

/** Whether a holder of a held card could use it at its moment now, whoever's turn it is. */
const canUseHeldCard = (state: GameState, seat: number, card: PlotCardKind): boolean => {
    if (!state.plot?.hands[seat].includes(card)) {
        return false
    }
    switch (card) {
        case "leadToVictory":
            return seat !== state.leader && !state.plot.leadToVictoryUsed
        case "kingReturns":
            return true
        default:
            return getPlotTargetsFor(state, seat, card).length > 0
    }
}

/**
 * Asks the first seat of `queue` that can use `card`, or closes the window when none can. Returns whether someone is
 * being asked.
 */
const askNext = (draft: DraftState, card: PlotCardKind, queue: readonly number[]): boolean => {
    const plot = draft.plot!
    const index = queue.findIndex(seat => canUseHeldCard(draft, seat, card))
    if (index === -1) {
        delete plot.window
        return false
    }
    plot.window = { card, player: queue[index], next: queue.slice(index + 1), required: false }
    draft.stage = "plotWindow"
    return true
}

/**
 * Opens the window for a held card: its holders who can use it are asked one by one, from the leader clockwise.
 * Returns false, changing nothing, when nobody can use it.
 */
export const openPlotWindow = (draft: DraftState, card: PlotCardKind): boolean => {
    if (!draft.plot) {
        return false
    }
    const holders = clockwiseFrom(draft.leader, draft.characters.length).filter(seat => draft.plot!.hands[seat].includes(card))
    return askNext(draft, card, holders)
}

/** Asks the next holder in the open window. Returns false once the window has closed. */
export const advancePlotWindow = (draft: DraftState): boolean => {
    const { card, next } = draft.plot!.window!
    return askNext(draft, card, next)
}

/** An immediate card was just given to `receiver`: it resolves before the leader gives the next card. */
export const openImmediateWindow = (draft: DraftState, card: PlotCardKind, receiver: number) => {
    const player = card === "showYourStrength" ? draft.leader : receiver
    draft.plot!.window = { card, player, next: [], required: card !== "areYouTheOne" }
    draft.stage = "plotWindow"
}

/** The card a player sees when looking at a team member's played card: after any Excalibur switch. */
export const peekQuestCard = (state: GameState, target: number) => {
    const quest = state.quests[activeQuestIndex(state)]
    const played = quest.pendingCards?.find(card => card.player === target)
    if (!played) {
        return undefined
    }
    return quest.pendingExcaliburTarget === target ? switchQuestCard(played.card) : played.card
}

const BEFORE_TEAM_CARDS: readonly PlotCardKind[] = ["leadToVictory", "restoreYourHonor", "areYouTheOne", "showYourStrength", "showYourTrueNature"]

const isBeforeTeam = (state: GameState) => {
    const card = state.plot?.window?.card
    return state.stage === "plotWindow" && card !== undefined && BEFORE_TEAM_CARDS.includes(card)
}

/** Whether a plot window is about the latest team (`kingReturns`, `weFoundYou`, `ambush`). */
export const isTeamPlotWindow = (state: GameState) => state.stage === "plotWindow" && !isBeforeTeam(state)

/**
 * The leader is about to act: first the Lead to Victory window; then, at the start of a quest, the deal and the
 * Restore Your Honor window; then team building. Without plot cards, straight to team building.
 */
export const beginLeaderTurn = (draft: DraftState) => {
    draft.stage = "teamBuilding"
    if (draft.plot && !openPlotWindow(draft, "leadToVictory")) {
        afterLeadToVictory(draft)
    }
}

/** After the Lead to Victory window: the deal when the quest has no team yet, else team building. */
export const afterLeadToVictory = (draft: DraftState) => {
    const questIndex = activeQuestIndex(draft)
    if (draft.quests[questIndex].teams.length === 0) {
        startPlotDeal(draft, questIndex)
    } else {
        draft.stage = "teamBuilding"
    }
}

const startPlotDeal = (draft: DraftState, questIndex: number) => {
    const plot = draft.plot!
    const cards = plot.deck.splice(0, getPlotDrawCount(draft.characters.length))
    if (!cards.length) {
        return afterPlotDeal(draft)
    }
    plot.drawn = cards
    plot.events.push({ type: "draw", quest: questIndex, team: draft.quests[questIndex].teams.length, player: draft.leader, cards: [...cards] })
    draft.stage = "plotDeal"
}

/** After a card was given and resolved: the next card, or the Restore Your Honor window once all are given. */
export const continuePlotDeal = (draft: DraftState) => {
    if (draft.plot!.drawn.length) {
        draft.stage = "plotDeal"
    } else {
        afterPlotDeal(draft)
    }
}

const afterPlotDeal = (draft: DraftState) => {
    if (!openPlotWindow(draft, "restoreYourHonor")) {
        draft.stage = "teamBuilding"
    }
}

/** The plot window being asked (`stage === "plotWindow"`), from a state or a player view. */
export const readPlotWindow = (game: { readonly stage: GameState["stage"]; readonly plot?: { readonly window?: PlotWindow } }) => {
    return game.stage === "plotWindow" ? game.plot?.window : undefined
}
