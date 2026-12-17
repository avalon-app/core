import { QuestCardKind } from './card';
import { Alignment, CharacterKey } from './character';
import { PlotCardKind } from './plot';
import { Rule } from './rule';
import {
    getAlignment, getAssassinSeat, getGoodMessagesLeft, getPendingActions, getPlayableCards, getShowableLoyalty,
    getUsablePlotCards
} from './selectors';
import {
    GameResult, GameState, LoyaltyCheck, PendingAction, PendingLoyaltyCheck, PlotEvent, PlotWindow, QuestStatus,
    Recruitment, Stage, StartInfo
} from './types';
import { upgradeState } from './upgrade';

/**
 * Someone the viewer learned about at the start of the game through a visibility rule.
 */
export type KnownPlayer = {
    readonly seat: number
    /** The id of the visibility rule that revealed them (e.g. `"merlinSeesEvil"`). */
    readonly via: string
    /** Present when the rule also reveals their exact character. */
    readonly character?: CharacterKey
}

export type TeamView = {
    readonly leader: number
    readonly members: readonly number[]
    readonly excaliburHolder?: number
    /** Who holds the watch token (rogue module), once the leader has given it. */
    readonly watchTokenHolder?: number
    /** Who has voted so far (`true` = has voted). */
    readonly voted: readonly boolean[]
    /** Every player's vote — only once the vote has resolved. */
    readonly votes?: readonly boolean[]
    readonly approved?: boolean
    /** Who rejected the approved team with The King Returns (plot cards); `approved` is then `false`. */
    readonly rejectedBy?: number
}

export type QuestView = {
    readonly teamSize: number
    readonly failsRequired: number
    readonly status: QuestStatus
    readonly teams: readonly TeamView[]
    /** Team members who have played their card, while the quest is being played. */
    readonly playedBy?: readonly number[]
    /** The viewer's own Excalibur decision made while cards are still being played (Excalibur holder only). */
    readonly pendingExcaliburTarget?: number | null
    readonly result?: {
        readonly success: boolean
        readonly failCount: number
        /** The cards without seats, in `QUEST_CARDS` order. `getLegacyQuestCards` gives the 2.x `boolean[]`. */
        readonly cards: readonly QuestCardKind[]
        readonly excalibur?: {
            readonly target: number
            /** Only shown to the Excalibur holder. */
            readonly originalCard?: QuestCardKind
        }
        /** The card the leader set aside (`rule.ambush`); it is not in `cards`. */
        readonly ambush?: {
            readonly target: number
            /** Only shown to that quest's leader. */
            readonly card?: QuestCardKind
        }
        /** The side whose messengers' aid was used on the fifth quest (see `QuestResult.messengerAid`). */
        readonly messengerAid?: Alignment
    }
}

export type LadyOfTheLakeUseView = {
    readonly afterQuest: number
    readonly holder: number
    readonly target: number
    /**
     * Classic mode: only shown to the holder who examined the target, and to everyone once the game has ended. With
     * loyalty cards it is never set; see `PlayerView.loyaltyChecks`.
     */
    readonly alignment?: Alignment
}

/**
 * A finished loyalty check as one seat sees it: everyone knows who checked whom.
 */
export type LoyaltyCheckView = PendingLoyaltyCheck & {
    /** The card shown — only to the viewer and the target, and to everyone once the game has ended. */
    readonly shown?: Alignment
}

/**
 * A plot event as one seat sees it: everything except what an ambush saw (`seen`), which only its user sees until the
 * game has ended.
 */
export type PlotEventView = PlotEvent

/**
 * The plot cards as everyone sees them: every hand is public; the deck's order is not.
 */
export type PlotView = {
    /** The cards each seat holds, by seat. */
    readonly hands: readonly (readonly PlotCardKind[])[]
    /** How many cards are left to draw. */
    readonly deckCount: number
    /** The cards the leader drew for this quest and has not given out yet (during `plotDeal`). */
    readonly drawn: readonly PlotCardKind[]
    readonly discards: readonly PlotCardKind[]
    /** The window being asked, during `plotWindow` (see `getPlotWindow`). */
    readonly window?: PlotWindow
    /** Every draw, give and use, in order. */
    readonly events: readonly PlotEventView[]
}

/**
 * Everything one seat is allowed to know. Safe to send to that player's client.
 */
export type PlayerView = {
    /** The viewer's seat; undefined for a spectator. */
    readonly seat?: number
    readonly character?: CharacterKey
    /** The viewer's current alignment (Lancelots may switch). */
    readonly alignment?: Alignment
    readonly knownPlayers: readonly KnownPlayer[]
    /** What the viewer learned at the start besides `knownPlayers` (the cleric: the first leader's alignment). */
    readonly startInfo?: readonly Omit<StartInfo, "viewer">[]
    /** The cards the viewer may play now (`getPlayableCards`); present only while they have a card to play. */
    readonly playableCards?: readonly QuestCardKind[]
    /** The loyalty cards the viewer may show now (`getShowableLoyalty`); present only while they are being checked. */
    readonly showableLoyalty?: readonly Alignment[]
    /** How many more good messages the viewer may play (good messengers only): 2 at first, 0 once both counted. */
    readonly goodMessagesLeft?: number
    /** The plot cards the viewer may use now (`getUsablePlotCards`); present only on their turn in a plot window. */
    readonly usablePlotCards?: readonly PlotCardKind[]
    readonly rule: Rule
    readonly stage: Stage
    readonly leader: number
    readonly quests: readonly QuestView[]
    readonly lancelotDeck?: {
        readonly revealedCards: readonly boolean[]
        readonly remaining: number
    }
    readonly ladyOfTheLake?: {
        readonly holder: number
        readonly uses: readonly LadyOfTheLakeUseView[]
    }
    /** The loyalty check waiting for its target's card, during `loyalty` (public). */
    readonly pendingLoyaltyCheck?: PendingLoyaltyCheck
    /** Finished loyalty checks, in order; present once there is one. */
    readonly loyaltyChecks?: readonly LoyaltyCheckView[]
    /** The revealer, once two quests have failed. */
    readonly revealer?: { readonly seat: number; readonly afterQuest: number }
    /** The assassin's guess in the recruitment stage, and whether it found the untrustworthy servant. */
    readonly recruitment?: Recruitment
    readonly assassination?: { readonly assassin: number; readonly target: number }
    /** The assassination of the two good messengers instead of Merlin (messenger module). */
    readonly messengerAssassination?: { readonly assassin: number; readonly targets: readonly [number, number] }
    /** The plot cards (`rule.plotCards`). */
    readonly plot?: PlotView
    readonly result?: GameResult
    /** Every seat's character and final alignment — only once the game has ended. */
    readonly players?: readonly { readonly character: CharacterKey; readonly alignment: Alignment }[]
    readonly pendingActions: readonly PendingAction[]
}

const getKnownPlayers = (state: GameState, seat: number): KnownPlayer[] => {
    const viewer = state.characters[seat]
    return state.rule.visibility
        .filter(rule => rule.viewers.includes(viewer))
        .flatMap(rule => state.characters.flatMap((character, other) => {
            if (other === seat || !rule.visible.includes(character)) {
                return []
            }
            const known: KnownPlayer = rule.revealCharacter?.includes(character)
                ? { seat: other, via: rule.id, character }
                : { seat: other, via: rule.id }
            return [known]
        }))
}

/**
 * Projects the full game state onto what one player — or a spectator, when `seat` is omitted — may know:
 * their own character and alignment, what their visibility rules and start-of-game information reveal, the quest
 * and loyalty cards they may play or show (and a good messenger's remaining messages), public game progress, the
 * results of their own Lady of the Lake and Excalibur uses, the cards they set aside as leader in an ambush, and
 * the loyalty cards they were shown or showed. Pending votes, played cards and the loyalty cards
 * of others stay hidden; everything, everyone's character included, is revealed once the game has ended.
 * A version 2 state (2.0, 2.1) is accepted.
 *
 * @throws {AvalonError} `INVALID_STATE` or `INVALID_PLAYER`.
 */
export const getPlayerView = (input: GameState, seat?: number): PlayerView => {
    const state = upgradeState(input)
    const ended = state.stage === "ended"
    const self = seat === undefined ? undefined : { seat, character: state.characters[seat], alignment: getAlignment(state, seat) }

    const quests: QuestView[] = state.quests.map(quest => {
        const lastTeam = quest.teams.length > 0 ? quest.teams[quest.teams.length - 1] : undefined
        const isExcaliburHolder = seat !== undefined && lastTeam?.excaliburHolder === seat
        const isLeader = seat !== undefined && lastTeam?.leader === seat
        return {
            teamSize: quest.teamSize,
            failsRequired: quest.failsRequired,
            status: quest.status,
            teams: quest.teams.map(team => ({
                leader: team.leader,
                members: [...team.members],
                ...(team.excaliburHolder !== undefined ? { excaliburHolder: team.excaliburHolder } : {}),
                ...(team.watchTokenHolder !== undefined ? { watchTokenHolder: team.watchTokenHolder } : {}),
                voted: team.votes.map(vote => vote !== null),
                ...(team.approved !== undefined ? { votes: team.votes.map(vote => vote === true), approved: team.approved } : {}),
                ...(team.rejectedBy !== undefined ? { rejectedBy: team.rejectedBy } : {}),
            })),
            ...(quest.pendingCards ? { playedBy: quest.pendingCards.map(card => card.player) } : {}),
            ...(isExcaliburHolder && quest.pendingExcaliburTarget !== undefined ? { pendingExcaliburTarget: quest.pendingExcaliburTarget } : {}),
            ...(quest.result ? {
                result: {
                    success: quest.result.success,
                    failCount: quest.result.failCount,
                    cards: [...quest.result.cards],
                    ...(quest.result.excalibur ? {
                        excalibur: isExcaliburHolder ? { ...quest.result.excalibur } : { target: quest.result.excalibur.target },
                    } : {}),
                    ...(quest.result.ambush ? {
                        ambush: isLeader ? { ...quest.result.ambush } : { target: quest.result.ambush.target },
                    } : {}),
                    ...(quest.result.messengerAid ? { messengerAid: quest.result.messengerAid } : {}),
                },
            } : {}),
        }
    })

    const assassin = getAssassinSeat(state)
    const pendingActions = getPendingActions(state).filter(action => {
        if (action.type === "assassinate") {
            // The assassin may act early in any stage; only the assassin is told so, to keep their identity secret.
            return state.stage === "assassination" || (seat !== undefined && seat === assassin)
        }
        if (action.type === "useExcalibur" && state.stage === "quest") {
            // Whether the holder has already decided during the quest is secret.
            return seat !== undefined && action.players.includes(seat)
        }
        return true
    })

    const startInfo = (state.startInfo ?? []).flatMap(({ viewer, ...info }) => viewer === seat ? [info] : [])
    const playableCards = seat === undefined ? [] : getPlayableCards(state, seat)
    const showableLoyalty = seat === undefined ? [] : getShowableLoyalty(state, seat)
    const usablePlotCards = seat === undefined ? [] : getUsablePlotCards(state, seat)
    const { plot } = state
    const character = self?.character
    const isGoodMessenger = character === "messengerSenior" || character === "messengerJunior"
    const seesLoyalty = (check: LoyaltyCheck) => ended || check.viewer === seat || check.target === seat

    return {
        ...(self ?? {}),
        knownPlayers: self ? getKnownPlayers(state, self.seat) : [],
        ...(startInfo.length ? { startInfo } : {}),
        ...(playableCards.length ? { playableCards } : {}),
        ...(showableLoyalty.length ? { showableLoyalty } : {}),
        ...(self && isGoodMessenger ? { goodMessagesLeft: getGoodMessagesLeft(state, self.seat) } : {}),
        ...(usablePlotCards.length ? { usablePlotCards } : {}),
        rule: JSON.parse(JSON.stringify(state.rule)),
        stage: state.stage,
        leader: state.leader,
        quests,
        ...(state.lancelotDeck ? {
            lancelotDeck: {
                revealedCards: state.lancelotDeck.cards.slice(0, state.lancelotDeck.revealed),
                remaining: state.lancelotDeck.cards.length - state.lancelotDeck.revealed,
            },
        } : {}),
        ...(state.ladyOfTheLake ? {
            ladyOfTheLake: {
                holder: state.ladyOfTheLake.holder,
                uses: state.ladyOfTheLake.uses.map(use => ended || use.holder === seat
                    ? { ...use }
                    : { afterQuest: use.afterQuest, holder: use.holder, target: use.target }),
            },
        } : {}),
        ...(state.pendingLoyaltyCheck ? { pendingLoyaltyCheck: { ...state.pendingLoyaltyCheck } } : {}),
        ...(state.loyaltyChecks ? {
            loyaltyChecks: state.loyaltyChecks.map(check => seesLoyalty(check)
                ? { ...check }
                : { source: check.source, viewer: check.viewer, target: check.target }),
        } : {}),
        ...(state.revealer ? { revealer: { ...state.revealer } } : {}),
        ...(state.recruitment ? { recruitment: { ...state.recruitment } } : {}),
        ...(state.assassination ? { assassination: { ...state.assassination } } : {}),
        ...(state.messengerAssassination ? {
            messengerAssassination: { assassin: state.messengerAssassination.assassin, targets: [...state.messengerAssassination.targets] as [number, number] },
        } : {}),
        ...(plot ? {
            plot: {
                hands: plot.hands.map(hand => [...hand]),
                deckCount: plot.deck.length,
                drawn: [...plot.drawn],
                discards: [...plot.discards],
                ...(plot.window && state.stage === "plotWindow" ? { window: { ...plot.window, next: [...plot.window.next] } } : {}),
                events: plot.events.map((event): PlotEventView => {
                    if (event.type === "draw") {
                        return { ...event, cards: [...event.cards] }
                    }
                    if (event.type === "use" && event.seen !== undefined && !ended && event.player !== seat) {
                        const { seen: _seen, ...rest } = event
                        return rest
                    }
                    return { ...event }
                }),
            },
        } : {}),
        ...(state.result ? { result: { ...state.result } } : {}),
        ...(ended ? { players: state.characters.map((character, index) => ({ character, alignment: getAlignment(state, index) })) } : {}),
        pendingActions,
    }
}
