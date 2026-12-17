import { isQuestCardKind, QUEST_CARDS, QuestCardKind, sortQuestCards, switchQuestCard, tallyQuestCards } from './card';
import { Alignment } from './character';
import { AvalonError } from './error';
import {
    afterQuestResolved, assertSeat, beginNextQuest, canAssassinate, cloneState, DraftState, endGame, isSeat,
    isTeamProposalLimitReached, nextSeat, startTeamBuilding, usesWatchToken
} from './internal';
import {
    advancePlotWindow, afterLeadToVictory, continuePlotDeal, getFaceUpPlayers, getPlotTargetsFor, isPlotCardKind,
    isTeamPlotWindow, openImmediateWindow, openPlotWindow, peekQuestCard, PLOT_CARDS, PlotCardKind
} from './plot';
import { getLadyOfTheLakeMode } from './rule';
import {
    getAlignment, getAssassinSeat, getCurrentQuestIndex, getLoyaltyCardsOf, getMessageTokens, getPlayableCardsOnQuest
} from './selectors';
import { GameAction, GameState, Stage } from './types';
import { upgradeState } from './upgrade';

type ActionOf<T extends GameAction["type"]> = Extract<GameAction, { type: T }>

const isAlignment = (value: unknown): value is Alignment => value === "good" || value === "evil"

const expectStage = (draft: DraftState, action: GameAction, stages: readonly Stage[]) => {
    if (!stages.includes(draft.stage)) {
        throw new AvalonError("INVALID_STAGE", `Cannot ${action.type} during ${draft.stage}`, { action: action.type, expected: stages, actual: draft.stage })
    }
}

const expectActor = (draft: DraftState, action: GameAction, allowed: readonly number[]) => {
    assertSeat(draft, action.player)
    if (!allowed.includes(action.player)) {
        throw new AvalonError("PLAYER_CANNOT_ACT", `Player ${action.player} cannot ${action.type} now`, { action: action.type, player: action.player, allowed })
    }
}

const expectBoolean = (value: unknown, details: Record<string, unknown>) => {
    if (typeof value !== "boolean") {
        throw new AvalonError("INVALID_VOTE", "Votes and quest cards must be booleans", details)
    }
}

/** The active quest and its latest team, which exist in every stage these handlers accept. */
const currentQuestAndTeam = (draft: DraftState) => {
    const questIndex = getCurrentQuestIndex(draft)
    const quest = draft.quests[questIndex]
    return { questIndex, quest, team: quest.teams[quest.teams.length - 1] }
}

const proposeTeam = (draft: DraftState, action: ActionOf<"proposeTeam">) => {
    expectStage(draft, action, ["teamBuilding"])
    expectActor(draft, action, [draft.leader])
    const { quest } = currentQuestAndTeam(draft)
    const { members, excaliburHolder } = action

    if (!Array.isArray(members) || members.length !== quest.teamSize) {
        throw new AvalonError("INVALID_TEAM_SIZE", `The team must have ${quest.teamSize} members`, { expected: quest.teamSize, actual: Array.isArray(members) ? members.length : members })
    }
    if (!members.every(member => isSeat(draft, member))) {
        throw new AvalonError("INVALID_TEAM_MEMBER", "Team members must be valid seats", { members })
    }
    if (new Set(members).size !== members.length) {
        throw new AvalonError("DUPLICATE_TEAM_MEMBER", "Team members must be distinct", { members })
    }
    if (draft.rule.excalibur) {
        if (excaliburHolder == null) {
            throw new AvalonError("EXCALIBUR_HOLDER_REQUIRED", "The leader must give Excalibur to a team member")
        }
        if (!members.includes(excaliburHolder) || excaliburHolder === draft.leader) {
            throw new AvalonError("INVALID_EXCALIBUR_HOLDER", "Excalibur must go to a team member other than the leader", { excaliburHolder, members, leader: draft.leader })
        }
    } else if (excaliburHolder != null) {
        throw new AvalonError("EXCALIBUR_DISABLED", "Excalibur is not part of this game")
    }

    quest.teams.push({
        leader: draft.leader,
        members: [...members],
        ...(excaliburHolder != null ? { excaliburHolder } : {}),
        votes: draft.characters.map(() => null),
    })
    draft.stage = "teamVote"
}

const voteTeam = (draft: DraftState, action: ActionOf<"voteTeam">) => {
    expectStage(draft, action, ["teamVote"])
    assertSeat(draft, action.player)
    expectBoolean(action.approve, { player: action.player, approve: action.approve })
    const { questIndex, team } = currentQuestAndTeam(draft)
    if (team.votes[action.player] !== null) {
        throw new AvalonError("ALREADY_ACTED", `Player ${action.player} has already voted`, { action: action.type, player: action.player })
    }
    team.votes[action.player] = action.approve
    if (team.votes.includes(null)) {
        return
    }

    const approvals = team.votes.filter(vote => vote === true).length
    team.approved = approvals * 2 > team.votes.length
    if (draft.plot) {
        // A vote has taken place: Lead to Victory may be used again.
        delete draft.plot.leadToVictoryUsed
    }
    if (!team.approved) {
        rejectTeam(draft, questIndex)
    } else if (!openPlotWindow(draft, "kingReturns")) {
        afterApproval(draft, questIndex)
    }
}

/** A team was rejected (by the vote, or by The King Returns): evil wins at the limit, else the next leader proposes. */
const rejectTeam = (draft: DraftState, questIndex: number) => {
    if (isTeamProposalLimitReached(draft, questIndex)) {
        endGame(draft, "evil", "teamProposalLimitReached")
    } else {
        draft.leader = nextSeat(draft.leader, draft.characters.length)
        startTeamBuilding(draft, questIndex, false)
    }
}

/** The team was approved and nobody used The King Returns: the watch token, else on to the quest. */
const afterApproval = (draft: DraftState, questIndex: number) => {
    if (usesWatchToken(draft, questIndex)) {
        draft.stage = "watch"
    } else {
        beforeQuest(draft)
    }
}

/** The We Found You window, then the quest. */
const beforeQuest = (draft: DraftState) => {
    if (!openPlotWindow(draft, "weFoundYou")) {
        startQuest(draft)
    }
}

/** The approved team starts playing its quest cards. */
const startQuest = (draft: DraftState) => {
    draft.stage = "quest"
    currentQuestAndTeam(draft).quest.pendingCards = []
}

const giveWatchToken = (draft: DraftState, action: ActionOf<"giveWatchToken">) => {
    expectStage(draft, action, ["watch"])
    expectActor(draft, action, [draft.leader])
    const { team } = currentQuestAndTeam(draft)
    const { target } = action
    if (!team.members.includes(target)) {
        throw new AvalonError("INVALID_WATCH_TOKEN_TARGET", "The watch token must go to a team member", { target, members: team.members })
    }
    team.watchTokenHolder = target
    beforeQuest(draft)
}

/** The card a `playQuestCard` plays: `card`, or the 2.x `success` boolean. */
const readQuestCard = (action: ActionOf<"playQuestCard">): QuestCardKind => {
    const { player, card, success } = action
    if (card === undefined) {
        expectBoolean(success, { player, success })
        return success ? "success" : "fail"
    }
    if (!isQuestCardKind(card)) {
        throw new AvalonError("INVALID_QUEST_CARD", "Unknown quest card", { player, card })
    }
    const agrees = typeof success === "boolean" && QUEST_CARDS[card].counts === (success ? "success" : "fail")
    if (success !== undefined && !agrees) {
        throw new AvalonError("INVALID_QUEST_CARD", "card and success disagree", { player, card, success })
    }
    return card
}

const playQuestCard = (draft: DraftState, action: ActionOf<"playQuestCard">) => {
    expectStage(draft, action, ["quest"])
    const { questIndex, quest, team } = currentQuestAndTeam(draft)
    expectActor(draft, action, team.members)
    const card = readQuestCard(action)
    const pendingCards = quest.pendingCards ?? []
    if (pendingCards.some(played => played.player === action.player)) {
        throw new AvalonError("ALREADY_ACTED", `Player ${action.player} has already played a card`, { action: action.type, player: action.player })
    }
    const playable = getPlayableCardsOnQuest(draft, action.player, questIndex)
    if (!playable.includes(card)) {
        if (card === "fail" && getAlignment(draft, action.player) === "good") {
            throw new AvalonError("GOOD_MUST_SUCCEED", "Good players must play success cards", { player: action.player })
        }
        throw new AvalonError("CARD_NOT_PLAYABLE", `Player ${action.player} cannot play ${card} on this quest`, { player: action.player, card, playable })
    }
    pendingCards.push({ player: action.player, card })
    quest.pendingCards = pendingCards
    // A card played face up (We Found You) is public at once.
    const faceUp = draft.plot?.events.find(event => event.type === "use" && event.card === "weFoundYou" && event.quest === questIndex && event.target === action.player)
    if (faceUp?.type === "use") {
        faceUp.revealed = card
    }
    if (pendingCards.length < team.members.length) {
        return
    }
    if (team.excaliburHolder !== undefined && quest.pendingExcaliburTarget === undefined) {
        // The holder has not decided yet: wait for them.
        draft.stage = "excalibur"
    } else {
        afterExcalibur(draft, questIndex)
    }
}

/** Every card is in and Excalibur has been used: the Ambush plot window, then the leader's set-aside or the result. */
const afterExcalibur = (draft: DraftState, questIndex: number) => {
    if (!openPlotWindow(draft, "ambush")) {
        afterPlotAmbush(draft, questIndex)
    }
}

/** The leader sets a card aside (`rule.ambush`), or the quest resolves. */
const afterPlotAmbush = (draft: DraftState, questIndex: number) => {
    if (draft.rule.ambush) {
        draft.stage = "ambush"
    } else {
        resolveQuest(draft, questIndex)
    }
}

const useExcalibur = (draft: DraftState, action: ActionOf<"useExcalibur">) => {
    expectStage(draft, action, ["quest", "excalibur"])
    if (!draft.rule.excalibur) {
        throw new AvalonError("EXCALIBUR_DISABLED", "Excalibur is not part of this game")
    }
    const { questIndex, quest, team } = currentQuestAndTeam(draft)
    const holder = team.excaliburHolder as number
    expectActor(draft, action, [holder])
    if (quest.pendingExcaliburTarget !== undefined) {
        throw new AvalonError("ALREADY_ACTED", `Player ${action.player} has already decided on Excalibur`, { action: action.type, player: action.player })
    }
    const target = action.target ?? null
    if (target !== null && (!team.members.includes(target) || target === holder)) {
        throw new AvalonError("INVALID_EXCALIBUR_TARGET", "Excalibur must target another team member", { target, holder, members: team.members })
    }
    if (target !== null && getFaceUpPlayers(draft).includes(target)) {
        throw new AvalonError("INVALID_EXCALIBUR_TARGET", "Excalibur cannot switch a card played face up", { target, reason: "faceUp" })
    }
    // Applied when the quest resolves; decided while cards are still being played, it stays secret until then.
    quest.pendingExcaliburTarget = target
    if (draft.stage === "excalibur") {
        afterExcalibur(draft, questIndex)
    }
}

const ambush = (draft: DraftState, action: ActionOf<"ambush">) => {
    expectStage(draft, action, ["ambush"])
    const { questIndex, team } = currentQuestAndTeam(draft)
    expectActor(draft, action, [team.leader])
    const { target } = action
    if (!team.members.includes(target)) {
        throw new AvalonError("INVALID_AMBUSH_TARGET", "The leader must set aside the card of a team member", { target, members: team.members })
    }
    resolveQuest(draft, questIndex, target)
}

/**
 * The side whose messengers' aid applies to the fifth quest, given the cards that count on it: three good messages
 * or more (this quest's included) take a fail away, two evil messages or more add one, and both cancel out. The
 * rulebook says a side *may* use its aid, so it is not used when it would turn the result against that side (with an
 * odd number of magic cards), nor by good when there is no fail to take away.
 */
const findMessengerAid = (draft: DraftState, questIndex: number, cards: readonly QuestCardKind[]): Alignment | undefined => {
    if (questIndex !== 4) {
        return undefined
    }
    const earlier = getMessageTokens(draft)
    const good = earlier.goodMessage + cards.filter(card => card === "goodMessage").length >= 3
    const evil = earlier.evilMessage + cards.filter(card => card === "evilMessage").length >= 2
    if (good === evil) {
        return undefined
    }
    const side: Alignment = good ? "good" : "evil"
    const { failsRequired } = draft.quests[questIndex]
    const without = tallyQuestCards(cards, failsRequired)
    if (side === "good" && without.failCount === 0) {
        return undefined
    }
    const wins = (success: boolean) => success === (side === "good")
    const aided = tallyQuestCards(cards, failsRequired, side === "good" ? -1 : 1)
    return wins(without.success) && !wins(aided.success) ? undefined : side
}

/**
 * Resolves a quest once every card is in, in this order:
 *
 * 1. Excalibur switches the target's card (see `switchQuestCard`).
 * 2. The ambush sets the card of `ambushTarget` aside: it counts for nothing, as if never played.
 * 3. Count the cards that count as fails against `failsRequired`. On the fifth quest the messengers' aid takes one
 *    away or adds one (`findMessengerAid`); then an odd number of magic cards reverses the result.
 * 4. Good messages that counted use up their messengers' allowance (`GameState.goodMessages`).
 * 5. `afterQuestResolved`: a rogue's solo win, the revealer, then three wins or losses, recruitment, assassination,
 *    Lady of the Lake.
 */
const resolveQuest = (draft: DraftState, questIndex: number, ambushTarget?: number) => {
    const quest = draft.quests[questIndex]
    const excaliburTarget = quest.pendingExcaliburTarget ?? null
    const played = quest.pendingCards ?? []
    const switched = played.map(({ player, card }) => ({ player, card: player === excaliburTarget ? switchQuestCard(card) : card }))
    const targetCard = played.find(card => card.player === excaliburTarget)
    const setAside = switched.find(card => card.player === ambushTarget)
    const counted = switched.filter(card => card !== setAside)
    const cards = counted.map(({ card }) => card)
    const messengerAid = findMessengerAid(draft, questIndex, cards)
    const { success, failCount } = tallyQuestCards(cards, quest.failsRequired, messengerAid === "good" ? -1 : messengerAid === "evil" ? 1 : 0)

    quest.status = success ? "succeeded" : "failed"
    quest.result = {
        success,
        failCount,
        // In a fixed order: the stored cards must not reveal who played what.
        cards: sortQuestCards(cards),
        ...(targetCard ? { excalibur: { target: targetCard.player, originalCard: targetCard.card } } : {}),
        ...(setAside ? { ambush: { target: setAside.player, card: setAside.card } } : {}),
        ...(messengerAid ? { messengerAid } : {}),
    }
    const goodMessages = counted.filter(({ card }) => card === "goodMessage").map(({ player }) => player)
    if (goodMessages.length) {
        draft.goodMessages = [...(draft.goodMessages ?? []), ...goodMessages]
    }
    delete quest.pendingCards
    delete quest.pendingExcaliburTarget
    afterQuestResolved(draft, questIndex)
}

const useLadyOfTheLake = (draft: DraftState, action: ActionOf<"useLadyOfTheLake">) => {
    expectStage(draft, action, ["ladyOfTheLake"])
    const lady = draft.ladyOfTheLake!
    expectActor(draft, action, [lady.holder])
    const { target } = action
    if (!isSeat(draft, target)) {
        throw new AvalonError("INVALID_LADY_OF_THE_LAKE_TARGET", "The Lady of the Lake must examine a valid seat", { target, reason: "invalidSeat" })
    }
    const formerHolders = [lady.holder, ...lady.uses.map(use => use.holder)]
    if (formerHolders.includes(target)) {
        throw new AvalonError("INVALID_LADY_OF_THE_LAKE_TARGET", "The Lady of the Lake cannot examine a current or former holder", { target, formerHolders, reason: "formerHolder" })
    }
    if (getLadyOfTheLakeMode(draft.rule) === "loyalty") {
        // The target picks a loyalty card; the token passes once they have shown it (see `finishLadyOfTheLake`).
        draft.pendingLoyaltyCheck = { source: "ladyOfTheLake", viewer: lady.holder, target }
        draft.stage = "loyalty"
        return
    }
    finishLadyOfTheLake(draft, target, getAlignment(draft, target))
}

/**
 * Records a Lady of the Lake use, passes her to the target and starts the next quest. `alignment` is what the classic
 * Lady reveals; with loyalty cards the result is the `LoyaltyCheck` instead.
 */
const finishLadyOfTheLake = (draft: DraftState, target: number, alignment?: Alignment) => {
    const lady = draft.ladyOfTheLake!
    const afterQuest = draft.quests.reduce((last, quest, index) => quest.status === "succeeded" || quest.status === "failed" ? index : last, -1)
    lady.uses.push({ afterQuest, holder: lady.holder, target, ...(alignment ? { alignment } : {}) })
    lady.holder = target
    beginNextQuest(draft, afterQuest + 1)
}

const showLoyalty = (draft: DraftState, action: ActionOf<"showLoyalty">) => {
    expectStage(draft, action, ["loyalty"])
    const check = draft.pendingLoyaltyCheck!
    expectActor(draft, action, [check.target])
    const { player, shown } = action
    if (!isAlignment(shown)) {
        throw new AvalonError("INVALID_LOYALTY_CARD", "A loyalty card is \"good\" or \"evil\"", { player, shown })
    }
    const showable = getLoyaltyCardsOf(draft, player)
    if (!showable.includes(shown)) {
        throw new AvalonError("LOYALTY_CARD_NOT_SHOWABLE", `Player ${player} cannot show the ${shown} loyalty card`, { player, shown, showable })
    }
    draft.loyaltyChecks = [...(draft.loyaltyChecks ?? []), { ...check, shown }]
    delete draft.pendingLoyaltyCheck
    switch (check.source) {
        case "ladyOfTheLake":
            finishLadyOfTheLake(draft, check.target)
            break
        default:
            // An immediate plot card: the leader gives out the next card.
            continuePlotDeal(draft)
            break
    }
}

/** The index in the active quest's `teams` that a plot event belongs to: the latest team, or the next one. */
const plotEventTeam = (draft: DraftState, questIndex: number) => {
    const { teams } = draft.quests[questIndex]
    return isTeamPlotWindow(draft) ? teams.length - 1 : teams.length
}

const givePlotCard = (draft: DraftState, action: ActionOf<"givePlotCard">) => {
    expectStage(draft, action, ["plotDeal"])
    expectActor(draft, action, [draft.leader])
    const plot = draft.plot!
    const { card, target } = action
    const index = plot.drawn.indexOf(card)
    if (index === -1) {
        throw new AvalonError("INVALID_PLOT_CARD", "The leader can only give a plot card they drew and have not given yet", { card, drawn: plot.drawn, reason: "notDrawn" })
    }
    if (!isSeat(draft, target) || target === draft.leader) {
        throw new AvalonError("INVALID_PLOT_TARGET", "Plot cards go to players other than the leader", { target, leader: draft.leader, reason: "invalidTarget" })
    }
    const questIndex = getCurrentQuestIndex(draft)
    plot.drawn.splice(index, 1)
    plot.events.push({ type: "give", quest: questIndex, team: plotEventTeam(draft, questIndex), player: draft.leader, card, target })
    if (PLOT_CARDS[card].timing === "immediate") {
        openImmediateWindow(draft, card, target)
    } else {
        plot.hands[target].push(card)
        continuePlotDeal(draft)
    }
}

/** Takes one copy of a card out of a seat's plot cards. */
const removePlotCard = (hand: PlotCardKind[], card: PlotCardKind) => {
    hand.splice(hand.indexOf(card), 1)
}

const usePlot = (draft: DraftState, action: ActionOf<"usePlot">) => {
    expectStage(draft, action, ["plotWindow"])
    const plot = draft.plot!
    const window = plot.window!
    expectActor(draft, action, [window.player])
    const { player, card, target, targetCard } = action
    if (!isPlotCardKind(card) || card !== window.card) {
        throw new AvalonError("INVALID_PLOT_CARD", `Only ${window.card} may be used now`, { card, usable: [window.card], reason: "notUsable" })
    }
    const takesTarget = card !== "leadToVictory" && card !== "kingReturns"
    if (takesTarget && !getPlotTargetsFor(draft, player, card).includes(target as number)) {
        throw new AvalonError("INVALID_PLOT_TARGET", `Invalid target for ${card}`, { card, target, targets: getPlotTargetsFor(draft, player, card), reason: "invalidTarget" })
    }
    if (card === "restoreYourHonor" && !(isPlotCardKind(targetCard) && plot.hands[target as number].includes(targetCard))) {
        throw new AvalonError("INVALID_PLOT_TARGET", "Take a plot card the target holds", { target, targetCard, hand: plot.hands[target as number], reason: "targetCard" })
    }

    const questIndex = getCurrentQuestIndex(draft)
    const team = plotEventTeam(draft, questIndex)
    if (PLOT_CARDS[card].timing === "held") {
        removePlotCard(plot.hands[player], card)
    }
    plot.discards.push(card)
    const use = { type: "use" as const, quest: questIndex, team, player, card, ...(takesTarget ? { target: target as number } : {}) }
    switch (card) {
        case "leadToVictory":
            plot.events.push(use)
            delete plot.window
            draft.leader = player
            plot.leadToVictoryUsed = true
            return afterLeadToVictory(draft)
        case "kingReturns": {
            plot.events.push(use)
            delete plot.window
            const { quest } = currentQuestAndTeam(draft)
            const rejected = quest.teams[quest.teams.length - 1]
            rejected.approved = false
            rejected.rejectedBy = player
            return rejectTeam(draft, questIndex)
        }
        case "weFoundYou":
            plot.events.push(use)
            return afterPlotTurn(draft)
        case "ambush":
            plot.events.push({ ...use, seen: peekQuestCard(draft, target as number) })
            return afterPlotTurn(draft)
        case "restoreYourHonor":
            plot.events.push({ ...use, targetCard })
            removePlotCard(plot.hands[target as number], targetCard as PlotCardKind)
            plot.hands[player].push(targetCard as PlotCardKind)
            return afterPlotTurn(draft)
        case "areYouTheOne":
        case "showYourStrength":
        case "showYourTrueNature": {
            plot.events.push(use)
            delete plot.window
            // Are You the One: the user examines the target. The other two: the user shows the target.
            const examines = card === "areYouTheOne"
            draft.pendingLoyaltyCheck = { source: card, viewer: examines ? player : target as number, target: examines ? target as number : player }
            draft.stage = "loyalty"
            return
        }
    }
}

const passPlot = (draft: DraftState, action: ActionOf<"passPlot">) => {
    expectStage(draft, action, ["plotWindow"])
    const plot = draft.plot!
    const window = plot.window!
    expectActor(draft, action, [window.player])
    if (window.required) {
        throw new AvalonError("PLOT_CARD_REQUIRED", `${window.card} must be used`, { card: window.card })
    }
    if (PLOT_CARDS[window.card].timing === "immediate") {
        // Are You the One, declined: discarded, and the deal goes on.
        plot.discards.push(window.card)
        delete plot.window
        return continuePlotDeal(draft)
    }
    afterPlotTurn(draft)
}

/** A holder has had their turn: ask the next one, or close the window and go on from its moment. */
const afterPlotTurn = (draft: DraftState) => {
    const { card } = draft.plot!.window!
    if (advancePlotWindow(draft)) {
        return
    }
    const questIndex = getCurrentQuestIndex(draft)
    switch (card) {
        case "leadToVictory":
            return afterLeadToVictory(draft)
        case "restoreYourHonor":
            draft.stage = "teamBuilding"
            return
        case "kingReturns":
            return afterApproval(draft, questIndex)
        case "weFoundYou":
            return startQuest(draft)
        case "ambush":
            return afterPlotAmbush(draft, questIndex)
    }
}

const recruit = (draft: DraftState, action: ActionOf<"recruit">) => {
    expectStage(draft, action, ["recruitment"])
    const assassin = getAssassinSeat(draft) as number
    expectActor(draft, action, [assassin])
    const { target } = action
    if (!isSeat(draft, target) || target === assassin) {
        throw new AvalonError("INVALID_RECRUITMENT_TARGET", "The assassin must name another valid seat", { target, assassin })
    }
    draft.recruitment = { assassin, target, recruited: draft.characters[target] === "untrustworthyServant" }
    draft.stage = "assassination"
}

const assassinate = (draft: DraftState, action: ActionOf<"assassinate">) => {
    const allowedStages: Stage[] = draft.rule.allowEarlyAssassination
        ? ["teamBuilding", "plotDeal", "plotWindow", "teamVote", "watch", "quest", "excalibur", "ambush", "ladyOfTheLake", "loyalty", "assassination"]
        : ["assassination"]
    expectStage(draft, action, allowedStages)
    const assassin = getAssassinSeat(draft)
    if (assassin === undefined || !canAssassinate(draft)) {
        throw new AvalonError("INVALID_STAGE", "There is nobody to assassinate in this game", { action: action.type, actual: draft.stage })
    }
    expectActor(draft, action, [assassin])
    const { target, targets } = action
    if (targets !== undefined) {
        if (target !== undefined) {
            throw new AvalonError("INVALID_ASSASSINATION_TARGET", "Name Merlin (target) or the messengers (targets), not both", { target, targets, reason: "targetAndTargets" })
        }
        return assassinateMessengers(draft, assassin, targets)
    }
    if (!isSeat(draft, target) || target === assassin) {
        throw new AvalonError("INVALID_ASSASSINATION_TARGET", "The assassin must target another valid seat", { target, assassin })
    }
    draft.assassination = { assassin, target }
    const hit = draft.characters[target] === "merlin"
    endGame(draft, hit ? "evil" : "good", hit ? "merlinAssassinated" : "assassinationMissed")
}

/** The assassin names both good messengers instead of Merlin: evil wins only if both are right. */
const assassinateMessengers = (draft: DraftState, assassin: number, targets: readonly number[]) => {
    if (!draft.characters.includes("messengerSenior")) {
        throw new AvalonError("INVALID_ASSASSINATION_TARGET", "There are no messengers to assassinate in this game", { targets, reason: "noMessengers" })
    }
    if (!Array.isArray(targets) || targets.length !== 2 || targets[0] === targets[1] || !targets.every(seat => isSeat(draft, seat) && seat !== assassin)) {
        throw new AvalonError("INVALID_ASSASSINATION_TARGET", "The assassin must name two other valid seats", { targets, assassin, reason: "invalidTargets" })
    }
    draft.messengerAssassination = { assassin, targets: [targets[0], targets[1]] }
    const hit = targets.every(seat => draft.characters[seat] === "messengerSenior" || draft.characters[seat] === "messengerJunior")
    endGame(draft, hit ? "evil" : "good", hit ? "messengersAssassinated" : "messengersMissed")
}

/**
 * Applies a player's move and returns the next state. The given state is never modified; when the move is illegal
 * an `AvalonError` is thrown and nothing changes. A version 2 state (2.0, 2.1) is accepted and comes back upgraded.
 *
 * @throws {AvalonError} `INVALID_STATE`, `UNKNOWN_ACTION`, `INVALID_STAGE`, `INVALID_PLAYER`, `PLAYER_CANNOT_ACT`,
 * `ALREADY_ACTED` or a move-specific code.
 */
export const applyAction = (state: GameState, action: GameAction): GameState => {
    const draft = cloneState(upgradeState(state))
    switch (action?.type) {
        case "proposeTeam": proposeTeam(draft, action); break
        case "voteTeam": voteTeam(draft, action); break
        case "giveWatchToken": giveWatchToken(draft, action); break
        case "playQuestCard": playQuestCard(draft, action); break
        case "useExcalibur": useExcalibur(draft, action); break
        case "ambush": ambush(draft, action); break
        case "givePlotCard": givePlotCard(draft, action); break
        case "usePlot": usePlot(draft, action); break
        case "passPlot": passPlot(draft, action); break
        case "useLadyOfTheLake": useLadyOfTheLake(draft, action); break
        case "showLoyalty": showLoyalty(draft, action); break
        case "recruit": recruit(draft, action); break
        case "assassinate": assassinate(draft, action); break
        default:
            throw new AvalonError("UNKNOWN_ACTION", "Unknown action type", { type: (action as { type?: unknown } | undefined)?.type })
    }
    return draft
}
