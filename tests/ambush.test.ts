import {
    applyAction, createGame, createRule, GameState, getCurrentTeam, getMessageTokens, getPendingActions, getPlayableCards,
    getPlayerView, getRogueTokens, QuestCardKind, Rule, validateRule, withCharacters
} from "../src"
import { expectAvalonError, giveWatch, playKinds, propose, setup, voteAll } from "./helpers"

// The ambush (the rulebook's trapper module), added in the 2.5 release.

// 8 players, leader 0: 0 merlin, 1 percival, 2-4 loyalServant · 5 morgana, 6 assassin, 7 minion
const eight = (options = {}) => setup(createRule(8, { ambush: true, ...options }))

const ambush = (state: GameState, target: number, player = state.leader) => applyAction(state, { type: "ambush", player, target })
const onQuest = (members: number[], state = eight(), excaliburHolder?: number) => voteAll(propose(state, members, excaliburHolder), true)
/** Proposes `members`, approves, plays the cards and sets `target`'s card aside. */
const runAmbushed = (state: GameState, members: number[], target: number, cards: Record<number, QuestCardKind> = {}) =>
    ambush(playKinds(onQuest(members, state), cards), target)

const reasonOf = (fn: () => unknown) => {
    try {
        fn()
    } catch (error) {
        return (error as { details?: { reason?: string } }).details?.reason
    }
    return undefined
}

describe("the ambush rule", () => {
    it("is an option of createRule from eight players", () => {
        const rule = createRule(8, { ambush: true })
        expect(rule.ambush).toBe(true)
        expect(rule.quests).toEqual(createRule(8).quests)
        expect(createRule(8)).not.toHaveProperty("ambush")
        expect(reasonOf(() => createRule(7, { ambush: true }))).toBe("ambushPlayerCount")
        expectAvalonError(() => createRule(7, { ambush: true }), "INVALID_RULE")
    })

    it("is checked by validateRule", () => {
        expect(reasonOf(() => validateRule({ ...createRule(7), ambush: true }))).toBe("ambushPlayerCount")
        const full: Rule = { ...createRule(8, { ambush: true }), quests: createRule(8).quests.map((quest, index) => index === 4 ? { ...quest, teamSize: 8 } : quest) }
        expect(reasonOf(() => validateRule(full))).toBe("teamSize")
        expect(() => validateRule({ ...createRule(10), ambush: true })).not.toThrow()
    })

    it("adds a member to every team", () => {
        const state = eight()
        expect(state.quests.map(quest => [quest.teamSize, quest.failsRequired])).toEqual([[4, 1], [5, 1], [5, 1], [6, 2], [6, 1]])
        expect(state.rule.quests.map(quest => quest.teamSize)).toEqual([3, 4, 4, 5, 5])
        expect(getPlayerView(state, 3).quests[0].teamSize).toBe(4)
        expectAvalonError(() => propose(state, [0, 1, 2]), "INVALID_TEAM_SIZE")
        expect(createGame(createRule(8), { firstLeader: 0 }).quests[0].teamSize).toBe(3)
    })
})

describe("the ambush stage", () => {
    it("comes once every card is in; the leader sets one aside", () => {
        const played = playKinds(onQuest([0, 1, 5, 7]), { 5: "fail" })
        expect(played.stage).toBe("ambush")
        expect(getPendingActions(played)).toEqual([{ type: "ambush", players: [0] }])
        expect(getCurrentTeam(played)).toMatchObject({ members: [0, 1, 5, 7] })
        expect(getPlayableCards(played, 1)).toEqual([])
        expect(getPlayerView(played, 4).pendingActions).toEqual([{ type: "ambush", players: [0] }])
        expect(getPlayerView(played, 4).quests[0].playedBy).toEqual([0, 1, 5, 7])

        const state = ambush(played, 5)
        expect(state.quests[0]).toEqual(expect.objectContaining({
            status: "succeeded",
            result: { success: true, failCount: 0, cards: ["success", "success", "success"], ambush: { target: 5, card: "fail" } },
        }))
        expect(state.stage).toBe("teamBuilding")
        expect(state.leader).toBe(1)
    })

    it("may take any team member's card, the leader's own included", () => {
        const played = playKinds(onQuest([0, 1, 5, 7]), { 5: "fail" })
        expect(ambush(played, 0).quests[0]).toMatchObject({ status: "failed", result: { failCount: 1, ambush: { target: 0, card: "success" } } })
        expect(ambush(played, 7).quests[0].result!.cards).toEqual(["success", "success", "fail"])
    })

    it("only the leader may ambush, a team member, during the ambush stage", () => {
        const played = playKinds(onQuest([0, 1, 5, 7]))
        expectAvalonError(() => ambush(played, 5, 1), "PLAYER_CANNOT_ACT")
        expectAvalonError(() => ambush(played, 2), "INVALID_AMBUSH_TARGET")
        expectAvalonError(() => ambush(played, 12), "INVALID_AMBUSH_TARGET")
        expectAvalonError(() => applyAction(played, { type: "playQuestCard", player: 0, card: "success" }), "INVALID_STAGE")
        expectAvalonError(() => ambush(onQuest([0, 1, 5, 7]), 5), "INVALID_STAGE")
        expectAvalonError(() => ambush(ambush(played, 5), 5), "INVALID_STAGE")
        expectAvalonError(() => ambush(playKinds(voteAll(propose(setup(createRule(8)), [0, 1, 5]), true)), 5), "INVALID_STAGE")
    })

    it("shows the card only to that quest's leader", () => {
        let state = runAmbushed(eight(), [0, 1, 5, 7], 7, { 7: "fail" })
        expect(getPlayerView(state, 0).quests[0].result!.ambush).toEqual({ target: 7, card: "fail" })
        for (const seat of [undefined, 1, 5, 7]) {
            expect(getPlayerView(state, seat).quests[0].result!.ambush).toEqual({ target: 7 })
        }
        state = runAmbushed(state, [0, 1, 2, 3, 4], 2)
        expect(getPlayerView(state, 1).quests[1].result!.ambush).toEqual({ target: 2, card: "success" })
        expect(getPlayerView(state, 1).quests[0].result!.ambush).toEqual({ target: 7 })
        expect(getPlayerView(state, 0).quests[1].result!.ambush).toEqual({ target: 2 })
    })

    it("does not stop an early assassination, which drops the cards", () => {
        const played = playKinds(onQuest([0, 1, 5, 7], eight({ allowEarlyAssassination: true })))
        expect(getPendingActions(played)).toEqual([{ type: "ambush", players: [0] }, { type: "assassinate", players: [6] }])
        const state = applyAction(played, { type: "assassinate", player: 6, target: 1 })
        expect(state.result).toEqual({ winner: "good", reason: "assassinationMissed" })
        expect(state.quests[0]).not.toHaveProperty("pendingCards")
    })
})

describe("Excalibur and the ambush", () => {
    const withExcalibur = () => eight({ excalibur: true })

    it("Excalibur comes first, and the leader sees the switched card", () => {
        let state = playKinds(onQuest([0, 1, 2, 5], withExcalibur(), 1), { 5: "fail" })
        expect(state.stage).toBe("excalibur")
        state = applyAction(state, { type: "useExcalibur", player: 1, target: 2 })
        expect(state.stage).toBe("ambush")
        expect(getPendingActions(state)).toEqual([{ type: "ambush", players: [0] }])
        expect(getPlayerView(state, 1).quests[0].pendingExcaliburTarget).toBe(2)
        expect(getPlayerView(state, 0).quests[0]).not.toHaveProperty("pendingExcaliburTarget")
        state = ambush(state, 2)
        expect(state.quests[0]).toMatchObject({
            status: "failed",
            result: { failCount: 1, cards: ["success", "success", "fail"], excalibur: { target: 2, originalCard: "success" }, ambush: { target: 2, card: "fail" } },
        })
        expect(state.quests[0]).not.toHaveProperty("pendingExcaliburTarget")
    })

    it("an early Excalibur decision goes straight to the ambush", () => {
        let state = onQuest([0, 1, 2, 5], withExcalibur(), 1)
        state = applyAction(state, { type: "useExcalibur", player: 1, target: 5 })
        state = playKinds(state, { 5: "fail" })
        expect(state.stage).toBe("ambush")
        state = ambush(state, 0)
        expect(state.quests[0]).toMatchObject({ status: "succeeded", result: { cards: ["success", "success", "success"], excalibur: { target: 5, originalCard: "fail" } } })
    })

    it("declining Excalibur still leads to the ambush", () => {
        let state = playKinds(onQuest([0, 1, 2, 5], withExcalibur(), 1), { 5: "fail" })
        state = applyAction(state, { type: "useExcalibur", player: 1, target: null })
        expect(state.stage).toBe("ambush")
        expect(ambush(state, 1).quests[0]).toMatchObject({ status: "failed", result: { cards: ["success", "success", "fail"], ambush: { target: 1 } } })
    })
})

describe("cards set aside count for nothing", () => {
    // 10 players, leader 0: 0 merlin, 1 percival, 2 messengerSenior, 3 messengerJunior, 4 sorcererGood, 5 loyalServant
    // · 6 sorcererEvil, 7 morgana, 8 assassin, 9 messengerEvil
    const ten = () => setup(withCharacters(createRule(10, { ambush: true }), {
        add: ["messengerSenior", "messengerJunior", "messengerEvil", "sorcererGood", "sorcererEvil"],
        remove: ["loyalServant", "loyalServant", "oberon", "loyalServant", "mordred"],
    }))

    it("a magic card does not reverse the result", () => {
        const state = runAmbushed(ten(), [0, 1, 4, 5], 4, { 4: "magic" })
        expect(state.quests[0]).toMatchObject({ status: "succeeded", result: { cards: ["success", "success", "success"], ambush: { target: 4, card: "magic" } } })
    })

    it("a message leaves no token and does not count against the allowance", () => {
        let state = runAmbushed(ten(), [0, 2, 3, 9], 2, { 2: "goodMessage", 3: "goodMessage", 9: "evilMessage" })
        expect(state.quests[0]).toMatchObject({ status: "failed", result: { cards: ["success", "goodMessage", "evilMessage"] } })
        expect(state.goodMessages).toEqual([3])
        expect(getPlayerView(state, 2).goodMessagesLeft).toBe(2)
        state = runAmbushed(state, [0, 1, 2, 5, 9], 9, { 9: "evilMessage" })
        expect(state.quests[1]).toMatchObject({ status: "succeeded", result: { cards: ["success", "success", "success", "success"] } })
        expect(getMessageTokens(state)).toEqual({ goodMessage: 1, evilMessage: 1 })
    })

    it("a rogue card leaves no rogue token", () => {
        // 8 players: 0 merlin, 1 percival, 2 rogueGood, 3-4 loyalServant · 5 morgana, 6 assassin, 7 rogueEvil
        let state = voteAll(propose(setup(withCharacters(createRule(8, { ambush: true }), { add: ["rogueGood", "rogueEvil"] })), [0, 2, 5, 7]), true)
        state = playKinds(giveWatch(state, 0), { 2: "rogueSuccess", 7: "rogueFail" })
        state = ambush(state, 7)
        expect(state.quests[0]).toMatchObject({ status: "succeeded", result: { cards: ["success", "success", "rogueSuccess"], ambush: { target: 7, card: "rogueFail" } } })
        expect(getRogueTokens(state)).toEqual({ rogueSuccess: 1, rogueFail: 0 })
    })
})
