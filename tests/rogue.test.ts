import {
    applyAction, CharacterKey, createRule, GameState, getCurrentTeam, getPendingActions, getPlayableCards, getPlayerView,
    getRogueTokens, getWinners, QuestCardKind, withCharacters
} from "../src"
import { expectAvalonError, giveWatch, playKinds, propose, rejectTeam, runQuest, runQuestWith, setup, voteAll } from "./helpers"

// The rogue module, added in the 2.4 release.

// 8 players, leader 0: 0 merlin, 1 percival, 2 rogueGood, 3-4 loyalServant · 5 morgana, 6 assassin, 7 rogueEvil
const eightRule = (options = {}, add: CharacterKey[] = ["rogueGood", "rogueEvil"]) => withCharacters(createRule(8, options), { add })
const eight = (options = {}) => setup(eightRule(options))

const play = (state: GameState, player: number, card: QuestCardKind) => applyAction(state, { type: "playQuestCard", player, card })
const approved = (members: number[], state = eight()) => voteAll(propose(state, members), true)

describe("the watch token", () => {
    it("is given by the leader once the team is approved", () => {
        const state = approved([0, 2, 5])
        expect(state.stage).toBe("watch")
        expect(getPendingActions(state)).toEqual([{ type: "giveWatchToken", players: [0] }])
        expect(getCurrentTeam(state)).toMatchObject({ members: [0, 2, 5], approved: true })
        expect(getPlayableCards(state, 2)).toEqual([])
        expect(state.quests[0]).not.toHaveProperty("pendingCards")

        const next = giveWatch(state, 2)
        expect(next.stage).toBe("quest")
        expect(getCurrentTeam(next)!.watchTokenHolder).toBe(2)
        expect(next.quests[0].pendingCards).toEqual([])
        expect(getPendingActions(next)).toEqual([{ type: "playQuestCard", players: [0, 2, 5] }])
    })

    it("goes to a team member, the leader included", () => {
        const state = approved([0, 2, 5])
        expect(getCurrentTeam(giveWatch(state, 0))!.watchTokenHolder).toBe(0)
        expectAvalonError(() => giveWatch(state, 1), "INVALID_WATCH_TOKEN_TARGET")
        expectAvalonError(() => giveWatch(state, 9), "INVALID_WATCH_TOKEN_TARGET")
        expectAvalonError(() => giveWatch(state, "2" as never), "INVALID_WATCH_TOKEN_TARGET")
    })

    it("is only given by the leader, once, during the watch stage", () => {
        const state = approved([0, 2, 5])
        expectAvalonError(() => applyAction(state, { type: "giveWatchToken", player: 2, target: 5 }), "PLAYER_CANNOT_ACT")
        expectAvalonError(() => play(state, 2, "success"), "INVALID_STAGE")
        expectAvalonError(() => giveWatch(giveWatch(state, 2), 5), "INVALID_STAGE")
        expectAvalonError(() => giveWatch(eight(), 0), "INVALID_STAGE")
        expectAvalonError(() => giveWatch(approved([0, 1, 5], setup(createRule(8))), 0), "INVALID_STAGE")
    })

    it("is used with a single rogue, and not without one", () => {
        expect(approved([0, 2, 5], setup(eightRule({}, ["rogueEvil"]))).stage).toBe("watch")
        expect(approved([0, 2, 5], setup(eightRule({}, ["rogueGood"]))).stage).toBe("watch")
        expect(approved([0, 2, 5], setup(createRule(8))).stage).toBe("quest")
    })

    it("is not used on the first two quests with five or six players", () => {
        // 6 players: 0 merlin, 1 percival, 2 rogueGood, 3 loyalServant · 4 morgana, 5 assassin
        let state = setup(withCharacters(createRule(6), { add: ["rogueGood"] }))
        state = approved([0, 2], state)
        expect(state.stage).toBe("quest")
        expect(getPlayableCards(state, 2)).toEqual(["success", "rogueSuccess"])
        state = playKinds(state, { 2: "rogueSuccess" })
        state = approved([0, 1, 2], state)
        expect(state.stage).toBe("quest")
        state = playKinds(state)
        state = approved([0, 1, 2, 3], state)
        expect(state.stage).toBe("watch")
    })

    it("is not given for a rejected team", () => {
        const state = rejectTeam(eight(), [0, 2, 5])
        expect(state.stage).toBe("teamBuilding")
        expect(state.leader).toBe(1)
    })

    it("does not stop an early assassination", () => {
        const state = approved([0, 2, 5], eight({ allowEarlyAssassination: true }))
        expect(getPendingActions(state)).toEqual([{ type: "giveWatchToken", players: [0] }, { type: "assassinate", players: [6] }])
        expect(applyAction(state, { type: "assassinate", player: 6, target: 0 }).result).toEqual({ winner: "evil", reason: "merlinAssassinated" })
    })

    it("is public", () => {
        const state = giveWatch(approved([0, 2, 5]), 5)
        for (const seat of [undefined, 0, 1, 2, 5, 7]) {
            expect(getPlayerView(state, seat).quests[0].teams[0].watchTokenHolder).toBe(5)
        }
        expect(getPlayerView(approved([0, 2, 5]), 1).quests[0].teams[0]).not.toHaveProperty("watchTokenHolder")
    })
})

describe("the rogues' cards", () => {
    const onQuest = (watch: number) => giveWatch(approved([0, 2, 7]), watch)

    it("each rogue may play his own rogue card, unless he holds the watch token", () => {
        const unwatched = onQuest(0)
        expect(getPlayableCards(unwatched, 2)).toEqual(["success", "rogueSuccess"])
        expect(getPlayableCards(unwatched, 7)).toEqual(["success", "fail", "rogueFail"])
        expect(getPlayableCards(unwatched, 0)).toEqual(["success"])
        expect(getPlayableCards(onQuest(2), 2)).toEqual(["success"])
        expect(getPlayableCards(onQuest(7), 7)).toEqual(["success", "fail"])
        expect(getPlayableCards(onQuest(2), 7)).toEqual(["success", "fail", "rogueFail"])
    })

    it("nobody else may play them", () => {
        const state = onQuest(0)
        expectAvalonError(() => play(state, 2, "rogueFail"), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => play(state, 7, "rogueSuccess"), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => play(state, 0, "rogueSuccess"), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => play(state, 2, "fail"), "GOOD_MUST_SUCCEED")
        expectAvalonError(() => play(onQuest(2), 2, "rogueSuccess"), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => play(onQuest(7), 7, "rogueFail"), "CARD_NOT_PLAYABLE")
        expect(() => play(onQuest(7), 7, "fail")).not.toThrow()
    })

    it("count as a success and a fail, and leave a rogue token", () => {
        let state = runQuestWith(eight(), [0, 2, 7], { 2: "rogueSuccess" }, 0)
        expect(state.quests[0]).toMatchObject({ status: "succeeded", result: { failCount: 0, cards: ["success", "success", "rogueSuccess"] } })
        state = runQuestWith(state, [0, 1, 2, 7], { 7: "rogueFail" }, 0)
        expect(state.quests[1]).toMatchObject({ status: "failed", result: { failCount: 1, cards: ["success", "success", "success", "rogueFail"] } })
        expect(getRogueTokens(state)).toEqual({ rogueSuccess: 1, rogueFail: 1 })
        expect(getRogueTokens(getPlayerView(state, 3))).toEqual({ rogueSuccess: 1, rogueFail: 1 })
        expect(getRogueTokens(eight())).toEqual({ rogueSuccess: 0, rogueFail: 0 })
    })

    it("Excalibur turns a rogue card into a standard card of the other kind, without a token", () => {
        let state = giveWatch(voteAll(propose(eight({ excalibur: true }), [0, 2, 7], 2), true), 0)
        state = playKinds(state, { 2: "rogueSuccess", 7: "rogueFail" })
        state = applyAction(state, { type: "useExcalibur", player: 2, target: 7 })
        expect(state.quests[0].result).toEqual({
            success: true, failCount: 0, cards: ["success", "success", "rogueSuccess"], excalibur: { target: 7, originalCard: "rogueFail" },
        })
        expect(getRogueTokens(state)).toEqual({ rogueSuccess: 1, rogueFail: 0 })
    })
})

describe("a rogue's solo win", () => {
    it("the good rogue wins alone with his second rogue success, on the third successful quest", () => {
        let state = runQuestWith(eight(), [0, 1, 2], { 2: "rogueSuccess" }, 0)
        state = runQuestWith(state, [0, 1, 3, 5], { 5: "fail" })
        state = runQuestWith(state, [0, 1, 3, 4])
        state = runQuestWith(state, [0, 1, 2, 3, 4], { 2: "rogueSuccess" }, 0)
        expect(state.stage).toBe("ended")
        expect(state.result).toEqual({ winner: "good", reason: "rogueSoloWin", soloWinner: 2 })
        expect(getWinners(state)).toEqual([2])
        expect(state).not.toHaveProperty("assassination")
        expect(getPendingActions(state)).toEqual([])
    })

    it("counts a rogue success on a failed quest", () => {
        let state = runQuestWith(eight(), [2, 5, 0], { 2: "rogueSuccess", 5: "fail" }, 0)
        expect(state.quests[0].status).toBe("failed")
        state = runQuestWith(state, [0, 1, 3, 4])
        state = runQuestWith(state, [0, 1, 3, 4])
        state = runQuestWith(state, [0, 1, 2, 3, 4], { 2: "rogueSuccess" }, 0)
        expect(state.result).toEqual({ winner: "good", reason: "rogueSoloWin", soloWinner: 2 })
    })

    it("needs the rogue card on the third successful quest itself", () => {
        let state = runQuestWith(eight(), [0, 1, 2], { 2: "rogueSuccess" }, 0)
        state = runQuestWith(state, [0, 1, 2, 3], { 2: "rogueSuccess" }, 0)
        state = runQuestWith(state, [0, 1, 3, 4])
        expect(getRogueTokens(state)).toEqual({ rogueSuccess: 2, rogueFail: 0 })
        expect(state.stage).toBe("assassination")
    })

    it("needs an earlier rogue card", () => {
        let state = runQuestWith(eight(), [0, 1, 3])
        state = runQuestWith(state, [0, 1, 3, 4])
        state = runQuestWith(state, [0, 1, 2, 3], { 2: "rogueSuccess" }, 0)
        expect(state.stage).toBe("assassination")
    })

    it("the evil rogue wins alone with his second rogue fail, on the third failed quest", () => {
        let state = runQuestWith(eight(), [0, 1, 7], { 7: "rogueFail" }, 0)
        state = runQuestWith(state, [0, 1, 3, 4])
        state = runQuestWith(state, [0, 1, 3, 5], { 5: "fail" })
        // The fourth quest needs two fails: Morgana's and the rogue's.
        state = runQuestWith(state, [0, 1, 3, 5, 7], { 5: "fail", 7: "rogueFail" }, 0)
        expect(state.result).toEqual({ winner: "evil", reason: "rogueSoloWin", soloWinner: 7 })
        expect(getWinners(state)).toEqual([7])
    })

    it("cannot come while the rogue holds the watch token", () => {
        let state = runQuestWith(eight(), [0, 1, 2], { 2: "rogueSuccess" }, 0)
        state = runQuestWith(state, [0, 1, 3, 5], { 5: "fail" })
        state = runQuestWith(state, [0, 1, 3, 4])
        state = giveWatch(approved([0, 1, 2, 3, 4], state), 2)
        expectAvalonError(() => play(state, 2, "rogueSuccess"), "CARD_NOT_PLAYABLE")
        state = playKinds(state)
        expect(state.stage).toBe("assassination")
    })
})

describe("a rogue's partial victory", () => {
    /** Two quests each, the fourth failed: the fifth quest decides. */
    const toFifthQuest = (state = eight()) => {
        state = runQuestWith(state, [0, 1, 3])
        state = runQuestWith(state, [0, 1, 3, 5], { 5: "fail" })
        state = runQuestWith(state, [0, 1, 3, 4])
        return runQuestWith(state, [0, 1, 3, 5, 6], { 5: "fail", 6: "fail" })
    }

    it("goes to the good rogue when good wins after the fifth quest", () => {
        let state = runQuestWith(toFifthQuest(), [0, 1, 2, 3, 4])
        state = applyAction(state, { type: "assassinate", player: 6, target: 1 })
        expect(state.result).toEqual({ winner: "good", reason: "assassinationMissed", partialWinner: 2 })
        expect(getWinners(state)).toEqual([0, 1, 2, 3, 4])
        expect(getPlayerView(state, 5).result).toEqual(state.result)
    })

    it("goes to the evil rogue when evil wins after the fifth quest", () => {
        let state = runQuestWith(toFifthQuest(), [0, 1, 2, 3, 4])
        state = applyAction(state, { type: "assassinate", player: 6, target: 0 })
        expect(state.result).toEqual({ winner: "evil", reason: "merlinAssassinated", partialWinner: 7 })
        expect(getWinners(state)).toEqual([5, 6, 7])

        const failed = runQuestWith(toFifthQuest(), [0, 1, 2, 3, 5], { 5: "fail" })
        expect(failed.result).toEqual({ winner: "evil", reason: "threeQuestsFailed", partialWinner: 7 })
    })

    it("needs the fifth quest to be played", () => {
        let state = runQuestWith(eight(), [0, 1, 5], { 5: "fail" })
        state = runQuestWith(state, [0, 1, 3, 4])
        state = runQuestWith(state, [0, 1, 3, 5], { 5: "fail" })
        state = runQuestWith(state, [0, 1, 3, 5, 6], { 5: "fail", 6: "fail" })
        expect(state.result).toEqual({ winner: "evil", reason: "threeQuestsFailed" })

        // The proposal limit on the fifth quest.
        let limited = toFifthQuest()
        for (let i = 0; i < 5; i++) {
            limited = rejectTeam(limited, [0, 1, 2, 3, 4])
        }
        expect(limited.result).toEqual({ winner: "evil", reason: "teamProposalLimitReached" })
    })

    it("needs the winning side's rogue in play", () => {
        let state = toFifthQuest(setup(eightRule({}, ["rogueGood"])))
        state = runQuestWith(state, [0, 1, 2, 3, 4])
        state = applyAction(state, { type: "assassinate", player: 6, target: 0 })
        expect(state.result).toEqual({ winner: "evil", reason: "merlinAssassinated" })
    })

    it("is not given in a game without rogues", () => {
        // 8 players, leader 0: 0 merlin, 1 percival, 2-4 loyalServant · 5 morgana, 6 assassin, 7 minion
        let state = setup(createRule(8))
        state = runQuest(state, [0, 1, 3])
        state = runQuest(state, [0, 1, 3, 5], [5])
        state = runQuest(state, [0, 1, 3, 4])
        state = runQuest(state, [0, 1, 3, 5, 6], [5, 6])
        state = runQuest(state, [0, 1, 2, 3, 4])
        state = applyAction(state, { type: "assassinate", player: 6, target: 1 })
        expect(state.result).toEqual({ winner: "good", reason: "assassinationMissed" })
    })
})

describe("getWinners", () => {
    it("is empty until the game has ended", () => {
        expect(getWinners(eight())).toEqual([])
        expect(getWinners(approved([0, 2, 5]))).toEqual([])
    })

    it("lists the seats of the winning side by their final alignment", () => {
        // 7 players with Lancelot: 0 merlin, 1 percival, 2 loyalServant, 3 lancelotGood · 4 morgana, 5 assassin, 6 lancelotEvil
        const game = setup(createRule(7, { lancelot: "rule2" }))
        const ended = (switched: boolean): GameState => ({
            ...game,
            stage: "ended",
            lancelotDeck: { cards: [switched, false, false, false, false], revealed: 1 },
            result: { winner: "evil", reason: "threeQuestsFailed" },
        })
        expect(getWinners(ended(false))).toEqual([4, 5, 6])
        expect(getWinners(ended(true))).toEqual([3, 4, 5])
    })

    it("counts a recruited untrustworthy servant with evil", () => {
        // 8 players: 0 merlin, 1 percival, 2 untrustworthyServant, 3-4 loyalServant · 5 morgana, 6 assassin, 7 minion
        let state = setup(withCharacters(createRule(8), { add: ["untrustworthyServant"] }))
        state = runQuest(runQuest(runQuest(state, [0, 1, 3]), [0, 1, 3, 4]), [0, 1, 2, 3])
        state = applyAction(state, { type: "recruit", player: 6, target: 2 })
        state = applyAction(state, { type: "assassinate", player: 2, target: 0 })
        expect(getWinners(state)).toEqual([2, 5, 6, 7])
    })
})

describe("the rogues' visibility", () => {
    const known = (state: GameState, seat: number) => getPlayerView(state, seat).knownPlayers

    it("nobody knows the evil rogue, and he knows nobody", () => {
        const state = eight()
        expect(known(state, 0)).toEqual([5, 6].map(seat => ({ seat, via: "merlinSeesEvil" })))
        expect(known(state, 5)).toEqual([{ seat: 6, via: "evilSeesEvil" }])
        expect(known(state, 6)).toEqual([{ seat: 5, via: "evilSeesEvil" }])
        expect(known(state, 7)).toEqual([])
        expect(known(state, 2)).toEqual([])
        expect(eightRule().visibility.flatMap(rule => [...rule.viewers, ...rule.visible])).not.toContain("rogueEvil")
    })
})
