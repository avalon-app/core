import {
    applyAction, createGame, createRule, GameState, getCurrentTeam, getPendingActions, getPlayerView, getPlotDeck,
    getPlotDrawCount, getPlotTargets, getPlotWindow, getUsablePlotCards, isPlotCardKind, PLOT_CARDS, PlotCardKind, Rule,
    RuleOptions, validateRule, withCharacters
} from "../src"
import { expectAvalonError, playKinds, propose, voteAll } from "./helpers"

// Plot cards, added in the 2.6 release.

/** The plot deck for `n` players with `first` on top, the rest in `getPlotDeck` order. */
const deckWith = (n: number, first: PlotCardKind[]) => {
    const rest = getPlotDeck(n)
    first.forEach(card => {
        const index = rest.indexOf(card)
        if (index === -1) {
            throw new Error(`no ${card} left in the deck`)
        }
        rest.splice(index, 1)
    })
    return [...first, ...rest]
}

const start = (rule: Rule, first: PlotCardKind[] = [], firstLeader = 0) =>
    createGame(rule, { characters: rule.characters, firstLeader, plotDeck: deckWith(rule.numberOfPlayers, first) })

/**
 * 10 players, leader 0, three cards a quest: 0 merlin, 1 percival, 2-5 loyalServant · 6 mordred, 7 morgana,
 * 8 assassin, 9 oberon. Teams of 3, 4, 4, 5, 5.
 */
const ten = (first: PlotCardKind[] = [], options: RuleOptions = {}) => start(createRule(10, { plotCards: true, ...options }), first)

const give = (state: GameState, card: PlotCardKind, target: number) => applyAction(state, { type: "givePlotCard", player: state.leader, card, target })
/** Gives out the drawn cards in order: `[card, target]` pairs. */
const deal = (state: GameState, gifts: [PlotCardKind, number][]) => gifts.reduce((next, [card, target]) => give(next, card, target), state)
const use = (state: GameState, card: PlotCardKind, target?: number, targetCard?: PlotCardKind) => applyAction(state, {
    type: "usePlot", player: getPlotWindow(state)!.player, card,
    ...(target !== undefined ? { target } : {}), ...(targetCard ? { targetCard } : {}),
})
const pass = (state: GameState) => applyAction(state, { type: "passPlot", player: getPlotWindow(state)!.player })
const show = (state: GameState) => applyAction(state, { type: "showLoyalty", player: state.pendingLoyaltyCheck!.target, shown: getPlayerView(state, state.pendingLoyaltyCheck!.target).showableLoyalty![0] })
const approve = (state: GameState, members: number[], excaliburHolder?: number) => voteAll(propose(state, members, excaliburHolder), true)

const last = <T>(items: readonly T[]) => items[items.length - 1]

const reasonOf = (fn: () => unknown) => {
    try {
        fn()
    } catch (error) {
        return (error as { details?: { reason?: string } }).details?.reason
    }
    return undefined
}

/** The three plain held cards most tests deal on the first quest, to seats 2, 3 and 4. */
const quiet: [PlotCardKind, number][] = [["charge", 2], ["charge", 3], ["kingReturns", 4]]

describe("the plot card rule", () => {
    it("is an option of createRule and checked by validateRule", () => {
        expect(createRule(5, { plotCards: true }).plotCards).toBe(true)
        expect(createRule(5)).not.toHaveProperty("plotCards")
        const four: Rule = { ...createRule(5, { plotCards: true }), numberOfPlayers: 4, characters: ["merlin", "loyalServant", "morgana", "assassin"] }
        expect(reasonOf(() => validateRule(four))).toBe("plotCardsPlayerCount")
        expect(() => validateRule({ ...four, plotCards: false })).not.toThrow()
    })

    it("plays 7 cards with five or six players and all 15 from seven", () => {
        const count = (deck: PlotCardKind[]) => deck.reduce<Record<string, number>>((counts, card) => ({ ...counts, [card]: (counts[card] ?? 0) + 1 }), {})
        expect(count(getPlotDeck(5))).toEqual({ kingReturns: 1, ambush: 2, leadToVictory: 2, restoreYourHonor: 1, charge: 1 })
        expect(getPlotDeck(6)).toEqual(getPlotDeck(5))
        expect(count(getPlotDeck(7))).toEqual({
            areYouTheOne: 2, showYourStrength: 1, showYourTrueNature: 1, kingReturns: 3, ambush: 2, leadToVictory: 2,
            weFoundYou: 1, restoreYourHonor: 1, charge: 2,
        })
        expect(getPlotDeck(12)).toEqual(getPlotDeck(7))
        expect(Object.values(PLOT_CARDS).reduce((total, { copies }) => total + copies.fiveToSix, 0)).toBe(7)
        expect(Object.values(PLOT_CARDS).reduce((total, { copies }) => total + copies.sevenPlus, 0)).toBe(15)
        expect(Object.entries(PLOT_CARDS).filter(([, { timing }]) => timing === "immediate").map(([card]) => card)).toEqual(["areYouTheOne", "showYourStrength", "showYourTrueNature"])
        expect(PLOT_CARDS.charge.timing).toBe("permanent")
        expect(isPlotCardKind("weFoundYou")).toBe(true)
        expect(isPlotCardKind("success")).toBe(false)
    })

    it("draws 1, 2 or 3 cards a quest, never more than the deck holds over five quests", () => {
        expect([5, 6, 7, 8, 9, 10, 11, 12].map(getPlotDrawCount)).toEqual([1, 1, 2, 2, 3, 3, 3, 3])
        for (let n = 5; n <= 12; n++) {
            expect(getPlotDrawCount(n) * 5).toBeLessThanOrEqual(getPlotDeck(n).length)
        }
    })
})

describe("createGame with plot cards", () => {
    it("starts with the first leader giving out the cards they drew", () => {
        const state = ten(["charge", "kingReturns", "ambush"])
        expect(state.stage).toBe("plotDeal")
        expect(state.plot!.drawn).toEqual(["charge", "kingReturns", "ambush"])
        expect(state.plot!.deck).toHaveLength(12)
        expect(state.plot!.hands).toEqual(Array.from({ length: 10 }, () => []))
        expect(state.plot!.events).toEqual([{ type: "draw", quest: 0, team: 0, player: 0, cards: ["charge", "kingReturns", "ambush"] }])
        expect(getPendingActions(state)).toEqual([{ type: "givePlotCard", players: [0] }])
    })

    it("shuffles the deck when none is given, and checks a given one", () => {
        const rule = createRule(7, { plotCards: true })
        const state = createGame(rule)
        expect([...state.plot!.drawn, ...state.plot!.deck].sort()).toEqual(getPlotDeck(7).sort())
        expectAvalonError(() => createGame(rule, { plotDeck: getPlotDeck(5) }), "INVALID_PLOT_DECK")
        expectAvalonError(() => createGame(createRule(7), { plotDeck: getPlotDeck(7) }), "INVALID_PLOT_DECK")
    })

    it("leaves games without plot cards as they were", () => {
        const state = createGame(createRule(10), { firstLeader: 0 })
        expect(state).not.toHaveProperty("plot")
        expect(state.stage).toBe("teamBuilding")
    })
})

describe("dealing plot cards", () => {
    it("gives the drawn cards to other players in the order the leader chooses", () => {
        let state = ten(["kingReturns", "ambush", "leadToVictory"])
        expectAvalonError(() => give(state, "kingReturns", 0), "INVALID_PLOT_TARGET")
        expectAvalonError(() => give(state, "charge", 2), "INVALID_PLOT_CARD")
        expectAvalonError(() => applyAction(state, { type: "givePlotCard", player: 1, card: "ambush", target: 2 }), "PLAYER_CANNOT_ACT")
        state = give(state, "leadToVictory", 4)
        expect(state.plot!.drawn).toEqual(["kingReturns", "ambush"])
        state = deal(state, [["ambush", 3], ["kingReturns", 3]])
        expect(state.stage).toBe("teamBuilding")
        expect(state.plot!.hands[3]).toEqual(["ambush", "kingReturns"])
        expect(state.plot!.hands[4]).toEqual(["leadToVictory"])
        expect(state.plot!.events.slice(1)).toEqual([
            { type: "give", quest: 0, team: 0, player: 0, card: "leadToVictory", target: 4 },
            { type: "give", quest: 0, team: 0, player: 0, card: "ambush", target: 3 },
            { type: "give", quest: 0, team: 0, player: 0, card: "kingReturns", target: 3 },
        ])
    })

    it("draws again only at the start of the next quest", () => {
        let state = deal(ten(["charge", "charge", "kingReturns"]), quiet)
        state = voteAll(propose(state, [0, 1, 2]), false)
        expect(state.stage).toBe("teamBuilding")
        expect(state.leader).toBe(1)
        state = approve(state, [1, 2, 3])
        state = pass(state) // seat 4's King Returns
        state = playKinds(state)
        expect(state.stage).toBe("plotDeal")
        expect(state.leader).toBe(2)
        expect(state.plot!.drawn).toHaveLength(3)
        expect(last(state.plot!.events)).toMatchObject({ type: "draw", quest: 1, team: 0, player: 2 })
    })

    it("keeps Charge for the rest of the game; the app runs it", () => {
        const state = deal(ten(["charge", "charge", "kingReturns"]), quiet)
        expect(state.plot!.hands[2]).toEqual(["charge"])
        expect(getPlayerView(state, 5).plot!.hands[3]).toEqual(["charge"])
        expect(state.plot!.discards).toEqual([])
    })
})

describe("immediate plot cards", () => {
    it("Are You the One: the receiver may examine a neighbour", () => {
        let state = give(ten(["areYouTheOne", "charge", "kingReturns"]), "areYouTheOne", 5)
        expect(state.stage).toBe("plotWindow")
        expect(getPlotWindow(state)).toEqual({ card: "areYouTheOne", player: 5, next: [], required: false })
        expect(getPendingActions(state)).toEqual([{ type: "usePlot", players: [5] }, { type: "passPlot", players: [5] }])
        expect(getUsablePlotCards(state, 5)).toEqual(["areYouTheOne"])
        expect(getUsablePlotCards(state, 0)).toEqual([])
        expect(getPlotTargets(state, 5, "areYouTheOne")).toEqual([4, 6])
        expectAvalonError(() => use(state, "areYouTheOne", 7), "INVALID_PLOT_TARGET")
        expectAvalonError(() => use(state, "kingReturns", 4), "INVALID_PLOT_CARD")
        state = use(state, "areYouTheOne", 6)
        expect(state.stage).toBe("loyalty")
        expect(state.pendingLoyaltyCheck).toEqual({ source: "areYouTheOne", viewer: 5, target: 6 })
        state = show(state)
        expect(state.loyaltyChecks).toEqual([{ source: "areYouTheOne", viewer: 5, target: 6, shown: "evil" }])
        expect(state.stage).toBe("plotDeal")
        expect(state.plot!.drawn).toEqual(["charge", "kingReturns"])
        expect(state.plot!.discards).toEqual(["areYouTheOne"])
        expect(state.plot!.hands[5]).toEqual([])
        expect(last(state.plot!.events)).toEqual({ type: "use", quest: 0, team: 0, player: 5, card: "areYouTheOne", target: 6 })
    })

    it("Are You the One may be declined", () => {
        const state = pass(give(ten(["areYouTheOne", "charge", "kingReturns"]), "areYouTheOne", 5))
        expect(state.stage).toBe("plotDeal")
        expect(state.plot!.discards).toEqual(["areYouTheOne"])
        expect(last(state.plot!.events)).toMatchObject({ type: "give", card: "areYouTheOne" })
    })

    it("Show Your Strength: the leader must show a loyalty card to another player", () => {
        let state = give(ten(["showYourStrength", "charge", "kingReturns"]), "showYourStrength", 5)
        expect(getPlotWindow(state)).toEqual({ card: "showYourStrength", player: 0, next: [], required: true })
        expect(getPendingActions(state)).toEqual([{ type: "usePlot", players: [0] }])
        expectAvalonError(() => pass(state), "PLOT_CARD_REQUIRED")
        expectAvalonError(() => use(state, "showYourStrength", 0), "INVALID_PLOT_TARGET")
        expectAvalonError(() => use(state, "showYourStrength"), "INVALID_PLOT_TARGET")
        state = use(state, "showYourStrength", 9)
        expect(state.pendingLoyaltyCheck).toEqual({ source: "showYourStrength", viewer: 9, target: 0 })
        state = show(state)
        expect(state.loyaltyChecks).toEqual([{ source: "showYourStrength", viewer: 9, target: 0, shown: "good" }])
        expect(last(state.plot!.events)).toEqual({ type: "use", quest: 0, team: 0, player: 0, card: "showYourStrength", target: 9 })
    })

    it("Show Your True Nature: the receiver must show a loyalty card, to the leader too", () => {
        let state = give(ten(["showYourTrueNature", "charge", "kingReturns"]), "showYourTrueNature", 7)
        expect(getPlotWindow(state)).toMatchObject({ card: "showYourTrueNature", player: 7, required: true })
        expectAvalonError(() => pass(state), "PLOT_CARD_REQUIRED")
        expect(getPlotTargets(state, 7, "showYourTrueNature")).toEqual([0, 1, 2, 3, 4, 5, 6, 8, 9])
        state = use(state, "showYourTrueNature", 0)
        expect(state.pendingLoyaltyCheck).toEqual({ source: "showYourTrueNature", viewer: 0, target: 7 })
        expect(getPlayerView(state, 7).showableLoyalty).toEqual(["evil"])
        state = show(state)
        expect(getPlayerView(state, 0).loyaltyChecks).toEqual([{ source: "showYourTrueNature", viewer: 0, target: 7, shown: "evil" }])
        expect(getPlayerView(state, 3).loyaltyChecks).toEqual([{ source: "showYourTrueNature", viewer: 0, target: 7 }])
    })

    it("a troublemaker shown by a plot card lies as usual", () => {
        const rule = withCharacters(createRule(10, { plotCards: true }), { add: ["troublemaker"], remove: ["loyalServant"] })
        const seat = rule.characters.indexOf("troublemaker")
        expect(seat).toBeGreaterThan(1)
        let state = give(start(rule, ["showYourTrueNature", "charge", "kingReturns"]), "showYourTrueNature", seat)
        state = use(state, "showYourTrueNature", 1)
        expect(getPlayerView(state, seat).showableLoyalty).toEqual(["evil"])
    })
})

describe("Lead to Victory", () => {
    it("lets its holder lead before the leader acts, once until the next vote", () => {
        let state = deal(ten(["leadToVictory", "leadToVictory", "kingReturns"]), [["leadToVictory", 4], ["leadToVictory", 6], ["kingReturns", 2]])
        expect(state.stage).toBe("teamBuilding")
        state = voteAll(propose(state, [0, 1, 2]), false)
        // Leader 1: holders asked from the leader clockwise.
        expect(getPlotWindow(state)).toEqual({ card: "leadToVictory", player: 4, next: [6], required: false })
        expect(getPendingActions(state)).toEqual([{ type: "usePlot", players: [4] }, { type: "passPlot", players: [4] }])
        expect(getPlotTargets(state, 4, "leadToVictory")).toEqual([])
        expect(getCurrentTeam(state)).toBeUndefined()
        state = use(state, "leadToVictory")
        expect(state.stage).toBe("teamBuilding")
        expect(state.leader).toBe(4)
        expect(state.plot!.hands[4]).toEqual([])
        expect(last(state.plot!.events)).toEqual({ type: "use", quest: 0, team: 1, player: 4, card: "leadToVictory" })
        // Seat 6 may lead again only after a vote.
        state = voteAll(propose(state, [4, 5, 6]), false)
        expect(getPlotWindow(state)).toMatchObject({ card: "leadToVictory", player: 6 })
        expect(state.leader).toBe(5)
    })

    it("is not offered to the leader, and is passed on", () => {
        let state = deal(ten(["leadToVictory", "leadToVictory", "kingReturns"]), [["leadToVictory", 1], ["leadToVictory", 3], ["kingReturns", 2]])
        state = voteAll(propose(state, [0, 1, 2]), false)
        expect(getPlotWindow(state)).toEqual({ card: "leadToVictory", player: 3, next: [], required: false })
        state = pass(state)
        expect(state.stage).toBe("teamBuilding")
        expect(state.leader).toBe(1)
    })

    it("at the start of a quest, comes before the deal: the new leader draws", () => {
        let state = deal(ten(["leadToVictory", "charge", "kingReturns", "ambush", "charge", "restoreYourHonor"]), [["leadToVictory", 6], ["charge", 2], ["kingReturns", 3]])
        state = playKinds(pass(approve(state, [0, 1, 2]))) // seat 3 keeps The King Returns
        expect(state.stage).toBe("plotWindow")
        expect(getPlotWindow(state)).toMatchObject({ card: "leadToVictory", player: 6 })
        state = use(state, "leadToVictory")
        expect(state.stage).toBe("plotDeal")
        expect(state.leader).toBe(6)
        expect(state.plot!.events.slice(-2)).toEqual([
            { type: "use", quest: 1, team: 0, player: 6, card: "leadToVictory" },
            { type: "draw", quest: 1, team: 0, player: 6, cards: ["ambush", "charge", "restoreYourHonor"] },
        ])
    })
})

describe("The King Returns", () => {
    it("rejects an approved team; it counts as a rejected proposal", () => {
        let state = deal(ten(["charge", "charge", "kingReturns"]), quiet)
        state = approve(state, [0, 1, 2])
        expect(getPlotWindow(state)).toEqual({ card: "kingReturns", player: 4, next: [], required: false })
        expect(getCurrentTeam(state)).toMatchObject({ members: [0, 1, 2], approved: true })
        state = use(state, "kingReturns")
        const team = state.quests[0].teams[0]
        expect(team.approved).toBe(false)
        expect(team.rejectedBy).toBe(4)
        expect(state.stage).toBe("teamBuilding")
        expect(state.leader).toBe(1)
        expect(last(state.plot!.events)).toEqual({ type: "use", quest: 0, team: 0, player: 4, card: "kingReturns" })
        expect(getPlayerView(state, 7).quests[0].teams[0]).toMatchObject({ approved: false, rejectedBy: 4, votes: Array(10).fill(true) })
    })

    it("can make evil win at the proposal limit", () => {
        let state = deal(ten(["charge", "charge", "kingReturns"]), quiet)
        for (let i = 0; i < 4; i++) {
            state = voteAll(propose(state, [0, 1, 2]), false)
        }
        state = use(approve(state, [0, 1, 2]), "kingReturns")
        expect(state.stage).toBe("ended")
        expect(state.result).toEqual({ winner: "evil", reason: "teamProposalLimitReached" })
    })

    it("lets the quest go on when declined", () => {
        const state = pass(approve(deal(ten(["charge", "charge", "kingReturns"]), quiet), [0, 1, 2]))
        expect(state.stage).toBe("quest")
        expect(state.plot!.hands[4]).toEqual(["kingReturns"])
    })
})

describe("We Found You", () => {
    const found = () => deal(ten(["weFoundYou", "charge", "kingReturns"], { excalibur: true }), [["weFoundYou", 3], ["charge", 2], ["kingReturns", 4]])

    it("makes a team member play face up; Excalibur may not switch that card", () => {
        let state = pass(approve(found(), [0, 1, 6], 1)) // King Returns declined
        expect(getPlotWindow(state)).toEqual({ card: "weFoundYou", player: 3, next: [], required: false })
        expect(getPlotTargets(state, 3, "weFoundYou")).toEqual([0, 1, 6])
        expectAvalonError(() => use(state, "weFoundYou", 3), "INVALID_PLOT_TARGET")
        state = use(state, "weFoundYou", 6)
        expect(state.stage).toBe("quest")
        expect(last(state.plot!.events)).toEqual({ type: "use", quest: 0, team: 0, player: 3, card: "weFoundYou", target: 6 })
        expect(reasonOf(() => applyAction(state, { type: "useExcalibur", player: 1, target: 6 }))).toBe("faceUp")
        expectAvalonError(() => applyAction(state, { type: "useExcalibur", player: 1, target: 6 }), "INVALID_EXCALIBUR_TARGET")
        state = applyAction(state, { type: "playQuestCard", player: 6, card: "fail" })
        expect(last(getPlayerView(state, 2).plot!.events)).toEqual({ type: "use", quest: 0, team: 0, player: 3, card: "weFoundYou", target: 6, revealed: "fail" })
        state = applyAction(state, { type: "useExcalibur", player: 1, target: 0 })
        state = applyAction(state, { type: "playQuestCard", player: 0, card: "success" })
        state = applyAction(state, { type: "playQuestCard", player: 1, card: "success" })
        expect(state.quests[0].result).toMatchObject({ success: false, failCount: 2, excalibur: { target: 0, originalCard: "success" } })
    })

    it("is asked after the watch token", () => {
        const rule = withCharacters(createRule(8, { plotCards: true }), { add: ["rogueGood", "rogueEvil"] })
        let state = deal(start(rule, ["weFoundYou", "charge"]), [["weFoundYou", 3], ["charge", 2]])
        state = approve(state, [0, 1, 2])
        // A game of eight: the watch token from the first quest.
        expect(state.stage).toBe("watch")
        state = applyAction(state, { type: "giveWatchToken", player: 0, target: 1 })
        expect(getPlotWindow(state)).toMatchObject({ card: "weFoundYou", player: 3 })
        expect(getCurrentTeam(state)).toMatchObject({ watchTokenHolder: 1 })
    })
})

describe("Ambush (plot card)", () => {
    const ambushers = (options: RuleOptions = {}) =>
        deal(ten(["ambush", "ambush", "kingReturns"], options), [["ambush", 2], ["ambush", 5], ["kingReturns", 4]])

    it("looks at a team member's card after Excalibur; only the user sees it", () => {
        let state = pass(approve(ambushers({ excalibur: true }), [0, 2, 7], 2))
        state = applyAction(state, { type: "useExcalibur", player: 2, target: 7 })
        state = playKinds(state, { 7: "fail" })
        expect(getPlotWindow(state)).toEqual({ card: "ambush", player: 2, next: [5], required: false })
        expect(getCurrentTeam(state)).toMatchObject({ members: [0, 2, 7] })
        expect(getPlotTargets(state, 2, "ambush")).toEqual([0, 7])
        state = use(state, "ambush", 7)
        expect(last(state.plot!.events)).toEqual({ type: "use", quest: 0, team: 0, player: 2, card: "ambush", target: 7, seen: "success" })
        // Seat 5 may look at another card, not the same one.
        expect(getPlotWindow(state)).toEqual({ card: "ambush", player: 5, next: [], required: false })
        expect(getPlotTargets(state, 5, "ambush")).toEqual([0, 2])
        expectAvalonError(() => use(state, "ambush", 7), "INVALID_PLOT_TARGET")
        state = use(state, "ambush", 0)
        expect(state.stage).toBe("plotDeal")
        expect(state.quests[0].result).toMatchObject({ success: true, cards: ["success", "success", "success"] })
        const seenBy = (seat: number) => getPlayerView(state, seat).plot!.events.filter(event => event.type === "use").map(event => event.type === "use" ? event.seen : undefined)
        expect(seenBy(2)).toEqual(["success", undefined])
        expect(seenBy(5)).toEqual([undefined, "success"])
        expect(seenBy(7)).toEqual([undefined, undefined])
    })

    it("comes before the leader's set-aside (rule.ambush) and changes no card", () => {
        let state = pass(approve(ambushers({ ambush: true }), [0, 1, 2, 7]))
        state = playKinds(state, { 7: "fail" })
        state = pass(use(state, "ambush", 7))
        expect(state.stage).toBe("ambush")
        state = applyAction(state, { type: "ambush", player: 0, target: 1 })
        expect(state.quests[0].result).toMatchObject({ success: false, failCount: 1, ambush: { target: 1, card: "success" } })
    })

    it("is used up", () => {
        let state = deal(ten(["ambush", "charge", "kingReturns"]), [["ambush", 2], ["charge", 3], ["kingReturns", 4]])
        state = pass(approve(state, [0, 2, 9]))
        state = use(playKinds(state), "ambush", 9)
        expect(state.quests[0].status).toBe("succeeded")
        expect(state.plot!.hands[2]).toEqual([])
    })
})

describe("Restore Your Honor", () => {
    it("takes a plot card from another player after the deal", () => {
        let state = deal(ten(["kingReturns", "restoreYourHonor", "charge"]), [["kingReturns", 3], ["charge", 4]])
        expect(state.stage).toBe("plotDeal")
        state = give(state, "restoreYourHonor", 6)
        expect(getPlotWindow(state)).toEqual({ card: "restoreYourHonor", player: 6, next: [], required: false })
        expect(getPlotTargets(state, 6, "restoreYourHonor")).toEqual([3, 4])
        expectAvalonError(() => use(state, "restoreYourHonor", 3, "charge"), "INVALID_PLOT_TARGET")
        expect(reasonOf(() => use(state, "restoreYourHonor", 3))).toBe("targetCard")
        expectAvalonError(() => use(state, "restoreYourHonor", 5, "kingReturns"), "INVALID_PLOT_TARGET")
        state = use(state, "restoreYourHonor", 4, "charge")
        expect(state.stage).toBe("teamBuilding")
        expect(state.plot!.hands[4]).toEqual([])
        expect(state.plot!.hands[6]).toEqual(["charge"])
        expect(state.plot!.discards).toEqual(["restoreYourHonor"])
        expect(last(state.plot!.events)).toEqual({ type: "use", quest: 0, team: 0, player: 6, card: "restoreYourHonor", target: 4, targetCard: "charge" })
    })

    it("may be kept for a later quest", () => {
        let state = deal(ten(["restoreYourHonor", "charge", "kingReturns"]), [["restoreYourHonor", 6], ["charge", 3], ["kingReturns", 4]])
        expect(getPlotWindow(state)).toMatchObject({ card: "restoreYourHonor", player: 6 })
        state = pass(state)
        expect(state.stage).toBe("teamBuilding")
        expect(state.plot!.hands[6]).toEqual(["restoreYourHonor"])
    })
})

describe("plot cards and the rest of the game", () => {
    it("allow an early assassination while dealing or asking", () => {
        const state = ten(["charge", "charge", "kingReturns"], { allowEarlyAssassination: true })
        expect(getPlayerView(state, 8).pendingActions).toContainEqual({ type: "assassinate", players: [8] })
        const ended = applyAction(give(state, "charge", 2), { type: "assassinate", player: 8, target: 0 })
        expect(ended.result).toMatchObject({ winner: "evil", reason: "merlinAssassinated" })
    })

    it("clear the window when the game ends during it", () => {
        const state = give(ten(["areYouTheOne", "charge", "kingReturns"], { allowEarlyAssassination: true }), "areYouTheOne", 5)
        const ended = applyAction(state, { type: "assassinate", player: 8, target: 1 })
        expect(ended.stage).toBe("ended")
        expect(ended.plot!.window).toBeUndefined()
        expect(getPlotWindow(ended)).toBeUndefined()
    })

    it("are public in every player's view, apart from the deck's order", () => {
        const state = give(deal(ten(["kingReturns", "ambush", "areYouTheOne"]), [["kingReturns", 3], ["ambush", 4]]), "areYouTheOne", 9)
        for (const seat of [undefined, 0, 7]) {
            const view = getPlayerView(state, seat)
            expect(view.plot).toEqual({
                hands: state.plot!.hands,
                deckCount: 12,
                drawn: [],
                discards: [],
                window: { card: "areYouTheOne", player: 9, next: [], required: false },
                events: state.plot!.events,
            })
            expect(view.plot).not.toHaveProperty("deck")
        }
        expect(getPlayerView(state, 9).usablePlotCards).toEqual(["areYouTheOne"])
        expect(getPlayerView(state, 0)).not.toHaveProperty("usablePlotCards")
        expect(getPlayerView(state, 0).pendingActions).toEqual([{ type: "usePlot", players: [9] }, { type: "passPlot", players: [9] }])
    })

    it("refuse plot actions in other stages and games", () => {
        const plain = createGame(createRule(10), { firstLeader: 0 })
        expectAvalonError(() => applyAction(plain, { type: "givePlotCard", player: 0, card: "charge", target: 1 }), "INVALID_STAGE")
        expectAvalonError(() => applyAction(plain, { type: "passPlot", player: 0 }), "INVALID_STAGE")
        const state = deal(ten(["charge", "charge", "kingReturns"]), quiet)
        expectAvalonError(() => applyAction(state, { type: "usePlot", player: 4, card: "kingReturns" }), "INVALID_STAGE")
        const asked = give(ten(["kingReturns", "charge", "areYouTheOne"]), "areYouTheOne", 5)
        expectAvalonError(() => applyAction(asked, { type: "passPlot", player: 4 }), "PLAYER_CANNOT_ACT")
        expectAvalonError(() => applyAction(asked, { type: "usePlot", player: 0, card: "areYouTheOne", target: 1 }), "PLAYER_CANNOT_ACT")
    })
})
