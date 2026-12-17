import {
    Alignment, applyAction, CharacterKey, createGame, createRule, GameState, getAlignment, getPendingActions,
    getPlayerView, getShowableLoyalty, Rule, withCharacters
} from "../src"
import { expectAvalonError, runQuest, setup } from "./helpers"

// Loyalty checks, the trickster and the troublemaker, added in the 2.3 release.

// 8 players, Lady of the Lake with loyalty cards:
// 0 merlin, 1 percival, 2 troublemaker, 3-4 loyalServant · 5 morgana, 6 assassin, 7 trickster
const eightRule = (options = {}) => withCharacters(createRule(8, { ladyOfTheLake: "loyalty", ...options }), { add: ["trickster", "troublemaker"] })
/** Leader 1, so the Lady of the Lake starts with Merlin (seat 0). */
const eight = (options = {}) => setup(eightRule(options), 1)

/** One quest won and one lost (the trickster fails it): Merlin holds the Lady of the Lake and must examine someone. */
const atLady = (state = eight()) => runQuest(runQuest(state, [1, 3, 4]), [2, 3, 4, 7], [7])

const show = (state: GameState, player: number, shown: Alignment) => applyAction(state, { type: "showLoyalty", player, shown })
const examine = (state: GameState, target: number) => applyAction(state, { type: "useLadyOfTheLake", player: state.ladyOfTheLake!.holder, target })

/** A copy of the game waiting for `target` to show a loyalty card to `viewer`. */
const checking = (state: GameState, target: number, viewer = 0): GameState => ({
    ...state,
    stage: "loyalty",
    pendingLoyaltyCheck: { source: "ladyOfTheLake", viewer, target },
})

describe("getShowableLoyalty", () => {
    // 0 merlin, 1 percival, 2 troublemaker, 3 untrustworthyServant, 4 cleric, 5 loyalServant
    // · 6 trickster, 7 morgana, 8 assassin, 9 lunatic
    const rule = withCharacters(createRule(10, { ladyOfTheLake: "loyalty" }), {
        add: ["troublemaker", "untrustworthyServant", "cleric", "trickster", "lunatic"],
        remove: ["loyalServant", "loyalServant", "loyalServant", "mordred", "oberon"],
    })
    const matrix: [CharacterKey, Alignment[]][] = [
        ["merlin", ["good"]],
        ["percival", ["good"]],
        ["loyalServant", ["good"]],
        ["cleric", ["good"]],
        ["untrustworthyServant", ["good"]],
        ["troublemaker", ["evil"]],
        ["morgana", ["evil"]],
        ["assassin", ["evil"]],
        ["lunatic", ["evil"]],
        ["trickster", ["good", "evil"]],
    ]

    it.each(matrix)("%s", (character, expected) => {
        const game = setup(rule)
        const seat = game.characters.indexOf(character)
        expect(getShowableLoyalty(checking(game, seat), seat)).toEqual(expected)
    })

    it("follows the Lancelots' current alignment", () => {
        // 7 players: 3 lancelotGood, 6 lancelotEvil; the first card switches them.
        const game = setup(createRule(7, { lancelot: "rule2", ladyOfTheLake: "loyalty" }))
        const unswitched = { ...game, lancelotDeck: { cards: [false, true, false, false, true], revealed: 1 } }
        const switched = { ...game, lancelotDeck: { cards: [true, false, false, false, false], revealed: 1 } }
        expect(getShowableLoyalty(checking(unswitched, 3), 3)).toEqual(["good"])
        expect(getShowableLoyalty(checking(unswitched, 6), 6)).toEqual(["evil"])
        expect(getShowableLoyalty(checking(switched, 3), 3)).toEqual(["evil"])
        expect(getShowableLoyalty(checking(switched, 6), 6)).toEqual(["good"])
    })

    it("is evil for a recruited untrustworthy servant", () => {
        const game = setup(rule)
        const recruited: GameState = { ...game, recruitment: { assassin: 8, target: 3, recruited: true } }
        expect(getShowableLoyalty(checking(recruited, 3), 3)).toEqual(["evil"])
    })

    it("is empty outside the loyalty stage and for anyone but the target", () => {
        const state = examine(atLady(), 7)
        expect(getShowableLoyalty(state, 7)).toEqual(["good", "evil"])
        expect(getShowableLoyalty(state, 0)).toEqual([])
        expect(getShowableLoyalty(atLady(), 7)).toEqual([])
        expect(getShowableLoyalty(eight(), 2)).toEqual([])
        expectAvalonError(() => getShowableLoyalty(state, 8), "INVALID_PLAYER")
    })
})

describe("the Lady of the Lake with loyalty cards", () => {
    it("asks the target for a loyalty card", () => {
        const state = examine(atLady(), 7)
        expect(state.stage).toBe("loyalty")
        expect(state.pendingLoyaltyCheck).toEqual({ source: "ladyOfTheLake", viewer: 0, target: 7 })
        expect(getPendingActions(state)).toEqual([{ type: "showLoyalty", players: [7] }])
        // The Lady stays with the holder until the card is shown.
        expect(state.ladyOfTheLake).toEqual({ holder: 0, uses: [] })
        expect(state).not.toHaveProperty("loyaltyChecks")
    })

    it("records the card shown, passes the Lady on and starts the next quest", () => {
        const before = examine(atLady(), 7)
        const state = show(before, 7, "good")
        expect(state.loyaltyChecks).toEqual([{ source: "ladyOfTheLake", viewer: 0, target: 7, shown: "good" }])
        expect(state).not.toHaveProperty("pendingLoyaltyCheck")
        // No alignment: with loyalty cards the holder learns only the card.
        expect(state.ladyOfTheLake).toEqual({ holder: 7, uses: [{ afterQuest: 1, holder: 0, target: 7 }] })
        expect(state.stage).toBe("teamBuilding")
        expect(state.leader).toBe(before.leader + 1)
        expect(state.quests[2].status).toBe("active")
    })

    it("keeps every check in order", () => {
        let state = show(examine(atLady(), 7), 7, "good")
        state = runQuest(state, [3, 4, 0, 1])
        state = show(examine(state, 2), 2, "evil")
        expect(state.loyaltyChecks).toEqual([
            { source: "ladyOfTheLake", viewer: 0, target: 7, shown: "good" },
            { source: "ladyOfTheLake", viewer: 7, target: 2, shown: "evil" },
        ])
        expect(state.ladyOfTheLake!.uses.map(use => use.afterQuest)).toEqual([1, 2])
    })

    it("lets the trickster show either card and makes the troublemaker lie", () => {
        const trickster = examine(atLady(), 7)
        expect(show(trickster, 7, "good").loyaltyChecks![0].shown).toBe("good")
        expect(show(trickster, 7, "evil").loyaltyChecks![0].shown).toBe("evil")

        const troublemaker = examine(atLady(), 2)
        expectAvalonError(() => show(troublemaker, 2, "good"), "LOYALTY_CARD_NOT_SHOWABLE")
        expect(show(troublemaker, 2, "evil").loyaltyChecks![0].shown).toBe("evil")
    })

    it("makes everyone else show their alignment", () => {
        expectAvalonError(() => show(examine(atLady(), 3), 3, "evil"), "LOYALTY_CARD_NOT_SHOWABLE")
        expectAvalonError(() => show(examine(atLady(), 5), 5, "good"), "LOYALTY_CARD_NOT_SHOWABLE")
        expect(() => show(examine(atLady(), 5), 5, "evil")).not.toThrow()
    })

    it("reports the cards the target may show", () => {
        let caught: unknown
        try {
            show(examine(atLady(), 2), 2, "good")
        } catch (error) {
            caught = error
        }
        expect((caught as { details: unknown }).details).toEqual({ player: 2, shown: "good", showable: ["evil"] })
    })

    it("only lets the target show, once, a loyalty card", () => {
        const state = examine(atLady(), 7)
        expectAvalonError(() => show(state, 0, "good"), "PLAYER_CANNOT_ACT")
        expectAvalonError(() => show(state, 9, "good"), "INVALID_PLAYER")
        expectAvalonError(() => show(state, 7, "blue" as never), "INVALID_LOYALTY_CARD")
        expectAvalonError(() => applyAction(state, { type: "showLoyalty", player: 7 } as never), "INVALID_LOYALTY_CARD")
        expectAvalonError(() => show(show(state, 7, "good"), 7, "good"), "INVALID_STAGE")
        expectAvalonError(() => show(atLady(), 7, "good"), "INVALID_STAGE")
        expectAvalonError(() => examine(state, 3), "INVALID_STAGE")
        expectAvalonError(() => applyAction(state, { type: "proposeTeam", player: state.leader, members: [0, 1, 2, 3] }), "INVALID_STAGE")
    })

    it("cannot examine a current or former holder", () => {
        let state = show(examine(atLady(), 7), 7, "evil")
        state = runQuest(state, [3, 4, 0, 1])
        expectAvalonError(() => examine(state, 0), "INVALID_LADY_OF_THE_LAKE_TARGET")
        expectAvalonError(() => examine(state, 7), "INVALID_LADY_OF_THE_LAKE_TARGET")
    })

    it("lets the assassin strike early during the check, which is then dropped", () => {
        const state = examine(atLady(eight({ allowEarlyAssassination: true })), 7)
        expect(getPendingActions(state)).toEqual([{ type: "showLoyalty", players: [7] }, { type: "assassinate", players: [6] }])
        const ended = applyAction(state, { type: "assassinate", player: 6, target: 0 })
        expect(ended.result).toEqual({ winner: "evil", reason: "merlinAssassinated" })
        expect(ended).not.toHaveProperty("pendingLoyaltyCheck")
        expect(ended).not.toHaveProperty("loyaltyChecks")
    })

    it.each<[Rule["ladyOfTheLake"]]>([[true], ["classic"]])("still reveals the alignment in classic mode (%p)", ladyOfTheLake => {
        // 7 players, leader 0, Lady starts with Oberon (6): 0 merlin, 1 percival, 2-3 loyalServant · 4 morgana, 5 assassin, 6 oberon
        let state = setup(createRule(7, { ladyOfTheLake }))
        state = runQuest(runQuest(state, [0, 1]), [0, 1, 2])
        state = examine(state, 4)
        expect(state.stage).toBe("teamBuilding")
        expect(state.ladyOfTheLake!.uses).toEqual([{ afterQuest: 1, holder: 6, target: 4, alignment: "evil" }])
        expect(state).not.toHaveProperty("loyaltyChecks")
        expect(state).not.toHaveProperty("pendingLoyaltyCheck")
    })
})

describe("the trickster and the troublemaker", () => {
    const known = (state: GameState, seat: number) => getPlayerView(state, seat).knownPlayers

    it("the trickster is seen like a minion; the troublemaker sees and is seen by nobody", () => {
        const state = eight()
        expect(known(state, 0)).toEqual([5, 6, 7].map(seat => ({ seat, via: "merlinSeesEvil" })))
        expect(known(state, 5)).toEqual([6, 7].map(seat => ({ seat, via: "evilSeesEvil" })))
        expect(known(state, 7)).toEqual([5, 6].map(seat => ({ seat, via: "evilSeesEvil" })))
        expect(known(state, 2)).toEqual([])
        expect(getAlignment(state, 2)).toBe("good")
        expect(getAlignment(state, 7)).toBe("evil")
    })

    it("play quest cards like any player of their side", () => {
        expect(atLady().quests[1]).toMatchObject({ status: "failed", result: { cards: ["success", "success", "success", "fail"] } })
        expectAvalonError(() => runQuest(eight(), [1, 2, 3], [2]), "GOOD_MUST_SUCCEED")
        expect(runQuest(eight(), [1, 7, 3], [7]).quests[0].status).toBe("failed")
    })

    it("both lie to the cleric", () => {
        // 8 players: 0 merlin, 1 percival, 2 cleric, 3 troublemaker, 4 loyalServant · 5 morgana, 6 assassin, 7 trickster
        const rule = withCharacters(createRule(8), { add: ["cleric", "troublemaker", "trickster"] })
        const deal = (firstLeader: number) => createGame(rule, { characters: rule.characters, firstLeader }).startInfo
        expect(deal(3)).toEqual([{ id: "clericSeesFirstLeader", viewer: 2, seat: 3, alignment: "evil" }])
        // The trickster has no move at night to choose a card with: he shows good.
        expect(deal(7)).toEqual([{ id: "clericSeesFirstLeader", viewer: 2, seat: 7, alignment: "good" }])
        expect(deal(5)).toEqual([{ id: "clericSeesFirstLeader", viewer: 2, seat: 5, alignment: "evil" }])
        expect(deal(4)).toEqual([{ id: "clericSeesFirstLeader", viewer: 2, seat: 4, alignment: "good" }])
    })

    it("need the Lady of the Lake, if any, to use loyalty cards", () => {
        const reason = (ladyOfTheLake: Rule["ladyOfTheLake"]) => {
            try {
                withCharacters(createRule(8, { ladyOfTheLake }), { add: ["troublemaker"] })
            } catch (error) {
                return (error as { details: { reason: string } }).details.reason
            }
            return "valid"
        }
        expect(reason(true)).toBe("ladyOfTheLakeMode")
        expect(reason("classic")).toBe("ladyOfTheLakeMode")
        expect(reason("loyalty")).toBe("valid")
        expect(reason(false)).toBe("valid")
    })
})
