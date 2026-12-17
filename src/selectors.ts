import { QUEST_CARDS, QuestCardKind } from './card';
import { Alignment, CHARACTERS, CharacterKey, isLancelot } from './character';
import { assertSeat, oppositeAlignment } from './internal';
import { getPlotTargetsFor, isTeamPlotWindow, PlotCardKind, readPlotWindow } from './plot';
import { GameState, PendingAction, PlotWindow, Quest, QuestResult, Stage, Team } from './types';

/**
 * Index of the quest being played, or -1 between quests (Lady of the Lake), during the assassination or after the game.
 */
export const getCurrentQuestIndex = (state: GameState): number => {
    return state.quests.findIndex(quest => quest.status === "active")
}

/**
 * The quest being played, if any.
 */
export const getCurrentQuest = (state: GameState): Quest | undefined => {
    return state.quests.find(quest => quest.status === "active")
}

const TEAM_STAGES: readonly GameState["stage"][] = ["teamVote", "watch", "quest", "excalibur", "ambush"]

/**
 * The team being voted on, receiving the watch token or carrying out the quest (Excalibur, the ambush and the plot
 * windows about it included: `kingReturns`, `weFoundYou`, `ambush`). Undefined while the leader is still choosing.
 */
export const getCurrentTeam = (state: GameState): Team | undefined => {
    if (!TEAM_STAGES.includes(state.stage) && !isTeamPlotWindow(state)) {
        return undefined
    }
    const quest = getCurrentQuest(state)
    return quest ? quest.teams[quest.teams.length - 1] : undefined
}

/**
 * Number of quests won by each side so far.
 */
export const getScore = (state: GameState) => ({
    succeeded: state.quests.filter(quest => quest.status === "succeeded").length,
    failed: state.quests.filter(quest => quest.status === "failed").length,
})

/**
 * Whether the Lancelots' alignments are currently swapped.
 */
export const areLancelotsSwitched = (state: GameState): boolean => {
    const deck = state.lancelotDeck
    if (!deck) {
        return false
    }
    return deck.cards.slice(0, deck.revealed).filter(Boolean).length % 2 === 1
}

/**
 * The current alignment of a seat, taking Lancelot switches and a recruited untrustworthy servant into account.
 *
 * @throws {AvalonError} `INVALID_PLAYER` for an invalid seat.
 */
export const getAlignment = (state: GameState, seat: number): Alignment => {
    assertSeat(state, seat)
    const character = state.characters[seat]
    const alignment = CHARACTERS[character].alignment
    if (isLancelot(character) && areLancelotsSwitched(state)) {
        return alignment === "good" ? "evil" : "good"
    }
    if (state.recruitment?.recruited && state.recruitment.target === seat) {
        return "evil"
    }
    return alignment
}

/**
 * The seats holding a character (several for loyal servants or minions).
 */
export const getSeatsOf = (state: GameState, character: CharacterKey): number[] => {
    return state.characters.flatMap((c, seat) => c === character ? [seat] : [])
}

/**
 * The seat that assassinates: the assassin character's seat, or the untrustworthy servant's once the assassin has
 * recruited him. Undefined when the assassin character is not in play.
 */
export const getAssassinSeat = (state: GameState): number | undefined => {
    if (state.recruitment?.recruited) {
        return state.recruitment.target
    }
    const seat = state.characters.indexOf(state.rule.assassin)
    return seat === -1 ? undefined : seat
}

/** How many good messages each good messenger may have count over a game (messenger module). */
const GOOD_MESSAGES_PER_MESSENGER = 2

/**
 * How many more good messages a seat may play: two at first for each good messenger, fewer as his messages count.
 * Zero for everyone else. Not exported from the package: see `PlayerView.goodMessagesLeft`.
 */
export const getGoodMessagesLeft = (state: GameState, seat: number): number => {
    const character = state.characters[seat]
    if (character !== "messengerSenior" && character !== "messengerJunior") {
        return 0
    }
    const used = (state.goodMessages ?? []).filter(player => player === seat).length
    return Math.max(0, GOOD_MESSAGES_PER_MESSENGER - used)
}

/**
 * The cards a seat may play on a given quest, by character and current alignment. Not exported from the package:
 * `getPlayableCards` is the public form.
 */
export const getPlayableCardsOnQuest = (state: GameState, seat: number, questIndex: number): QuestCardKind[] => {
    const quest = state.quests[questIndex]
    const watched = quest.teams[quest.teams.length - 1]?.watchTokenHolder === seat
    switch (state.characters[seat]) {
        case "messengerSenior":
        case "messengerJunior":
            return getGoodMessagesLeft(state, seat) > 0 ? ["success", "goodMessage"] : ["success"]
        case "messengerEvil":
            return ["success", "fail", "evilMessage"]
        case "sorcererGood":
        case "sorcererEvil":
            return ["success", "magic"]
        case "rogueGood":
            return watched ? ["success"] : ["success", "rogueSuccess"]
        case "rogueEvil":
            return watched ? ["success", "fail"] : ["success", "fail", "rogueFail"]
    }
    if (getAlignment(state, seat) === "good") {
        return ["success"]
    }
    switch (state.characters[seat]) {
        case "lunatic":
            return ["fail"]
        case "brute":
            return questIndex < 3 ? ["success", "fail"] : ["success"]
        default:
            return ["success", "fail"]
    }
}

/**
 * The cards a seat may play now, in `QUEST_CARDS` order: empty unless the game is in `quest` and the seat is on the
 * team and has not played yet. The engine checks `playQuestCard` against the same list, so use it to draw the hand.
 *
 * - Good players: `success` only.
 * - Evil players: `success` or `fail`; the lunatic only `fail`; the brute `fail` only on the first three quests.
 * - Lancelots play by their current alignment.
 * - Sorcerers: `success` or `magic` — the evil one never `fail`.
 * - Rogues: what their side may play, plus their rogue card (`rogueSuccess` for the good rogue, `rogueFail` for the
 *   evil one) unless they hold the watch token.
 * - Good messengers: `success`, or `goodMessage` until two of their messages have counted.
 * - The evil messenger: `success`, `fail` or `evilMessage`.
 *
 * @throws {AvalonError} `INVALID_PLAYER` for an invalid seat.
 */
export const getPlayableCards = (state: GameState, seat: number): QuestCardKind[] => {
    assertSeat(state, seat)
    const team = getCurrentTeam(state)
    const questIndex = getCurrentQuestIndex(state)
    if (state.stage !== "quest" || !team || !team.members.includes(seat)) {
        return []
    }
    if ((state.quests[questIndex].pendingCards ?? []).some(card => card.player === seat)) {
        return []
    }
    return getPlayableCardsOnQuest(state, seat, questIndex)
}

/**
 * The loyalty cards a seat may show when checked, by character and current alignment. Not exported from the
 * package: `getShowableLoyalty` is the public form.
 */
export const getLoyaltyCardsOf = (state: GameState, seat: number): Alignment[] => {
    const alignment = getAlignment(state, seat)
    switch (state.characters[seat]) {
        case "trickster":
            return ["good", "evil"]
        case "troublemaker":
            return [oppositeAlignment(alignment)]
        default:
            return [alignment]
    }
}

/**
 * The loyalty cards a seat may show now, `good` before `evil`: empty unless the game is in `loyalty` and the seat is
 * the target of the pending check. The engine checks `showLoyalty` against the same list, so use it to tell the
 * player which card they may pick.
 *
 * - Most players: their current alignment (Lancelots as switched, a recruited untrustworthy servant `evil`).
 * - The troublemaker: the opposite of his alignment, so `evil`.
 * - The trickster: either card.
 *
 * @throws {AvalonError} `INVALID_PLAYER` for an invalid seat.
 */
export const getShowableLoyalty = (state: GameState, seat: number): Alignment[] => {
    assertSeat(state, seat)
    if (state.stage !== "loyalty" || state.pendingLoyaltyCheck?.target !== seat) {
        return []
    }
    return getLoyaltyCardsOf(state, seat)
}

/**
 * The 2.x reading of a quest result's cards (`QuestResult` or `QuestView["result"]`): `true` for each card that
 * counts as a success, `false` for each that counts as a fail, successes first. Magic cards count as neither and
 * are left out. Results of standard games read exactly as they did in 2.1.
 */
export const getLegacyQuestCards = (result: Pick<QuestResult, "cards">): boolean[] => {
    // Also accepts the boolean cards of a version 2 state that has not been upgraded.
    const cards = result.cards as readonly (QuestCardKind | boolean)[]
    return cards
        .flatMap(card => typeof card === "boolean" ? [card] : QUEST_CARDS[card].counts === null ? [] : [QUEST_CARDS[card].counts === "success"])
        .sort((a, b) => Number(b) - Number(a))
}

/**
 * The quests as far as their results go: a `GameState` or a `PlayerView`.
 */
type QuestResults = { readonly quests: readonly { readonly result?: Pick<QuestResult, "cards"> }[] }

/**
 * The rogue tokens on the board (rogue module), from a state or a player view: one for each quest whose revealed
 * cards include a rogue success (`rogueSuccess`) or a rogue fail (`rogueFail`). Public. A rogue wins alone when the
 * third quest his side wins brings his count to two or more.
 */
export const getRogueTokens = (game: QuestResults): { readonly rogueSuccess: number; readonly rogueFail: number } => {
    const count = (card: QuestCardKind) => game.quests.filter(quest => quest.result?.cards.includes(card)).length
    return { rogueSuccess: count("rogueSuccess"), rogueFail: count("rogueFail") }
}

/**
 * The message tokens on the board (messenger module), from a state or a player view: one for each good message
 * (`goodMessage`) and each evil message (`evilMessage`) among the revealed cards. Public. After the fifth quest's
 * cards, three good messages or more take a fail away from it and two evil messages or more add one; both cancel out
 * (see `QuestResult.messengerAid`).
 */
export const getMessageTokens = (game: QuestResults): { readonly goodMessage: number; readonly evilMessage: number } => {
    const count = (card: QuestCardKind) => game.quests.reduce((total, quest) => total + (quest.result?.cards.filter(other => other === card).length ?? 0), 0)
    return { goodMessage: count("goodMessage"), evilMessage: count("evilMessage") }
}

/**
 * The plot window being asked (plot cards, `plotWindow` stage), from a state or a player view: which card, whose turn,
 * who is still to be asked. Undefined in every other stage.
 */
export const getPlotWindow = (game: { readonly stage: Stage; readonly plot?: { readonly window?: PlotWindow } }): PlotWindow | undefined => {
    return readPlotWindow(game)
}

/**
 * The plot cards a seat may use now (`usePlot`): the window's card when it is that seat's turn, else nothing. Giving
 * out drawn cards during `plotDeal` is `givePlotCard`, not listed here.
 *
 * @throws {AvalonError} `INVALID_PLAYER` for an invalid seat.
 */
export const getUsablePlotCards = (state: GameState, seat: number): PlotCardKind[] => {
    assertSeat(state, seat)
    const window = readPlotWindow(state)
    return window && window.player === seat ? [window.card] : []
}

/**
 * The seats a seat may target with a plot card now, in seat order; empty unless the card is usable now
 * (`getUsablePlotCards`), and for `leadToVictory` and `kingReturns`, which take no target.
 *
 * - `areYouTheOne`: the two neighbours. `showYourStrength`, `showYourTrueNature`: anyone else.
 * - `weFoundYou`: another team member not already playing face up. `ambush`: another team member whose card is face
 *   down and has not been looked at on this quest.
 * - `restoreYourHonor`: anyone else holding a plot card (any of their cards may be taken).
 *
 * @throws {AvalonError} `INVALID_PLAYER` for an invalid seat.
 */
export const getPlotTargets = (state: GameState, seat: number, card: PlotCardKind): number[] => {
    if (!getUsablePlotCards(state, seat).includes(card)) {
        return []
    }
    return getPlotTargetsFor(state, seat, card)
}

/**
 * The seats that won, in seat order; empty until the game has ended. Usually every seat whose final alignment is the
 * winner (Lancelots as switched, a recruited untrustworthy servant evil). After a rogue's solo win, only the rogue
 * (`result.soloWinner`): his own side lost too. A rogue with a partial victory (`result.partialWinner`) is included.
 */
export const getWinners = (state: GameState): number[] => {
    const { result } = state
    if (state.stage !== "ended" || !result) {
        return []
    }
    if (result.soloWinner !== undefined) {
        return [result.soloWinner]
    }
    return state.characters.flatMap((_, seat) => getAlignment(state, seat) === result.winner ? [seat] : [])
}

/**
 * What the game is waiting for, and who may do it. Empty once the game has ended.
 *
 * Some entries are secret, so never send the result of this function to players (`getPlayerView` filters them):
 * with `rule.allowEarlyAssassination` an `assassinate` entry reveals the assassin in every stage, and during `quest`
 * the presence of a `useExcalibur` entry tells whether the holder has already decided.
 */
export const getPendingActions = (state: GameState): PendingAction[] => {
    const pending: PendingAction[] = []
    const quest = getCurrentQuest(state)
    const team = getCurrentTeam(state)
    const assassin = getAssassinSeat(state)
    switch (state.stage) {
        case "teamBuilding":
            pending.push({ type: "proposeTeam", players: [state.leader] })
            break
        case "plotDeal":
            pending.push({ type: "givePlotCard", players: [state.leader] })
            break
        case "plotWindow": {
            const window = readPlotWindow(state)
            if (window) {
                pending.push({ type: "usePlot", players: [window.player] })
                if (!window.required) {
                    pending.push({ type: "passPlot", players: [window.player] })
                }
            }
            break
        }
        case "teamVote":
            if (team) {
                pending.push({ type: "voteTeam", players: team.votes.flatMap((vote, seat) => vote === null ? [seat] : []) })
            }
            break
        case "watch":
            pending.push({ type: "giveWatchToken", players: [state.leader] })
            break
        case "quest":
            if (team && quest) {
                const played = new Set((quest.pendingCards ?? []).map(card => card.player))
                pending.push({ type: "playQuestCard", players: team.members.filter(member => !played.has(member)) })
                // The Excalibur holder may decide before the last card is played.
                if (team.excaliburHolder !== undefined && quest.pendingExcaliburTarget === undefined) {
                    pending.push({ type: "useExcalibur", players: [team.excaliburHolder] })
                }
            }
            break
        case "excalibur":
            if (team && team.excaliburHolder !== undefined) {
                pending.push({ type: "useExcalibur", players: [team.excaliburHolder] })
            }
            break
        case "ambush":
            if (team) {
                pending.push({ type: "ambush", players: [team.leader] })
            }
            break
        case "ladyOfTheLake":
            if (state.ladyOfTheLake) {
                pending.push({ type: "useLadyOfTheLake", players: [state.ladyOfTheLake.holder] })
            }
            break
        case "loyalty":
            if (state.pendingLoyaltyCheck) {
                pending.push({ type: "showLoyalty", players: [state.pendingLoyaltyCheck.target] })
            }
            break
        case "recruitment":
            if (assassin !== undefined) {
                pending.push({ type: "recruit", players: [assassin] })
            }
            break
        case "assassination":
            if (assassin !== undefined) {
                pending.push({ type: "assassinate", players: [assassin] })
            }
            break
        case "ended":
            return pending
    }
    if (state.stage !== "assassination" && state.stage !== "recruitment" && state.rule.allowEarlyAssassination && assassin !== undefined && state.characters.includes("merlin")) {
        pending.push({ type: "assassinate", players: [assassin] })
    }
    return pending
}
