import {
    applyAction, createRule, GameState, getMessageTokens, getPendingActions, getPlayableCards, getPlayerView, getWinners,
    QuestCardKind, validateRule, withCharacters
} from "../src"
import { expectAvalonError, playKinds, propose, runQuestWith, setup, voteAll } from "./helpers"

// The messenger module, added in the 2.5 release.

const MESSENGERS = ["messengerSenior", "messengerJunior", "messengerEvil"] as const

// 8 players, leader 0: 0 merlin, 1 percival, 2 messengerSenior, 3 messengerJunior, 4 loyalServant
// · 5 morgana, 6 assassin, 7 messengerEvil
const eightRule = (options = {}, seniorSeesJunior = false) =>
    withCharacters(createRule(8, options), { add: [...MESSENGERS], messengerSeniorSeesJunior: seniorSeesJunior })
const eight = (options = {}) => setup(eightRule(options))

// 10 players with the sorcerers too, leader 0: 0 merlin, 1 percival, 2 messengerSenior, 3 messengerJunior,
// 4 sorcererGood, 5 loyalServant · 6 sorcererEvil, 7 morgana, 8 assassin, 9 messengerEvil
const tenWithSorcerers = () => setup(withCharacters(createRule(10), {
    add: [...MESSENGERS, "sorcererGood", "sorcererEvil"],
    remove: ["loyalServant", "loyalServant", "oberon", "loyalServant", "mordred"],
}))

const play = (state: GameState, player: number, card: QuestCardKind) => applyAction(state, { type: "playQuestCard", player, card })
const onQuest = (members: number[], state = eight()) => voteAll(propose(state, members), true)

/** Plays the given quests in order, each as `[members, cards]`. */
const quests = (state: GameState, ...list: [number[], Record<number, QuestCardKind>?][]) =>
    list.reduce((next, [members, cards]) => runQuestWith(next, members, cards), state)

describe("the messengers' cards", () => {
    it("good messengers may play success or a good message, the evil one success, fail or an evil message", () => {
        const state = onQuest([2, 3, 7])
        expect(state.characters).toEqual(["merlin", "percival", "messengerSenior", "messengerJunior", "loyalServant", "morgana", "assassin", "messengerEvil"])
        expect(getPlayableCards(state, 2)).toEqual(["success", "goodMessage"])
        expect(getPlayableCards(state, 3)).toEqual(["success", "goodMessage"])
        expect(getPlayableCards(state, 7)).toEqual(["success", "fail", "evilMessage"])
        expectAvalonError(() => play(state, 2, "fail"), "GOOD_MUST_SUCCEED")
        expectAvalonError(() => play(state, 2, "evilMessage"), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => play(state, 7, "goodMessage"), "CARD_NOT_PLAYABLE")
    })

    it("nobody else may play a message", () => {
        const state = onQuest([0, 4, 5])
        expect(getPlayableCards(state, 0)).toEqual(["success"])
        expect(getPlayableCards(state, 5)).toEqual(["success", "fail"])
        expectAvalonError(() => play(state, 0, "goodMessage"), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => play(state, 5, "evilMessage"), "CARD_NOT_PLAYABLE")
    })

    it("a good message counts as a success, an evil message as a fail", () => {
        let state = runQuestWith(eight(), [2, 3, 4], { 2: "goodMessage", 3: "goodMessage" })
        expect(state.quests[0]).toMatchObject({ status: "succeeded", result: { failCount: 0, cards: ["success", "goodMessage", "goodMessage"] } })
        state = runQuestWith(state, [0, 1, 2, 7], { 7: "evilMessage" })
        expect(state.quests[1]).toMatchObject({ status: "failed", result: { failCount: 1, cards: ["success", "success", "success", "evilMessage"] } })
    })

    it("each good messenger may have two good messages count over the game", () => {
        let state = eight()
        expect(getPlayerView(state, 2).goodMessagesLeft).toBe(2)
        state = quests(state, [[2, 3, 4], { 2: "goodMessage" }], [[0, 1, 2, 4], { 2: "goodMessage", 4: "success" }])
        expect(state.goodMessages).toEqual([2, 2])
        expect(getPlayerView(state, 2).goodMessagesLeft).toBe(0)
        expect(getPlayerView(state, 3).goodMessagesLeft).toBe(2)

        state = onQuest([0, 2, 3, 4], state)
        expect(getPlayableCards(state, 2)).toEqual(["success"])
        expect(getPlayableCards(state, 3)).toEqual(["success", "goodMessage"])
        expectAvalonError(() => play(state, 2, "goodMessage"), "CARD_NOT_PLAYABLE")
        state = playKinds(state, { 3: "goodMessage" })
        expect(state.goodMessages).toEqual([2, 2, 3])
        expect(getPlayerView(state, 3).goodMessagesLeft).toBe(1)
    })

    it("the evil messenger has no such limit", () => {
        let state = eight()
        for (const members of [[0, 1, 7], [0, 1, 4, 7], [0, 1, 4, 7]]) {
            state = onQuest(members, state)
            expect(getPlayableCards(state, 7)).toEqual(["success", "fail", "evilMessage"])
            state = playKinds(state, { 7: "evilMessage" })
        }
        expect(getMessageTokens(state)).toEqual({ goodMessage: 0, evilMessage: 3 })
        expect(state.result).toEqual({ winner: "evil", reason: "threeQuestsFailed" })
    })

    it("a good message Excalibur switches is a fail, and does not count against the allowance", () => {
        let state = voteAll(propose(eight({ excalibur: true }), [2, 3, 4], 3), true)
        state = playKinds(state, { 2: "goodMessage" })
        state = applyAction(state, { type: "useExcalibur", player: 3, target: 2 })
        expect(state.quests[0].result).toMatchObject({
            success: false, cards: ["success", "success", "fail"], excalibur: { target: 2, originalCard: "goodMessage" },
        })
        expect(state).not.toHaveProperty("goodMessages")
        expect(getMessageTokens(state)).toEqual({ goodMessage: 0, evilMessage: 0 })
        expect(getPlayerView(state, 2).goodMessagesLeft).toBe(2)
    })
})

describe("message tokens", () => {
    it("count every message among the revealed cards, in the state and in every view", () => {
        const state = quests(eight(), [[2, 3, 7], { 2: "goodMessage", 3: "goodMessage", 7: "evilMessage" }])
        expect(getMessageTokens(state)).toEqual({ goodMessage: 2, evilMessage: 1 })
        expect(getMessageTokens(getPlayerView(state))).toEqual({ goodMessage: 2, evilMessage: 1 })
        expect(getMessageTokens(getPlayerView(state, 5))).toEqual({ goodMessage: 2, evilMessage: 1 })
    })
})

describe("the messengers' aid on the fifth quest", () => {
    // Good messages on the first two quests: three in all.
    const goodBackup = (state = eight()) => quests(state,
        [[2, 3, 4], { 2: "goodMessage", 3: "goodMessage" }],
        [[0, 1, 2, 5], { 2: "goodMessage", 5: "fail" }],
        [[0, 1, 3, 4]],
        [[0, 1, 5, 6, 7], { 5: "fail", 6: "fail" }])
    // Evil messages on two quests.
    const evilBackup = (state = eight()) => quests(state,
        [[0, 1, 7], { 7: "evilMessage" }],
        [[0, 1, 2, 3]],
        [[0, 4, 5, 7], { 7: "evilMessage" }],
        [[0, 1, 2, 3, 4]])

    it("three good messages take a fail away", () => {
        let state = goodBackup()
        expect(state.quests.map(quest => quest.status)).toEqual(["succeeded", "failed", "succeeded", "failed", "active"])
        expect(getMessageTokens(state)).toEqual({ goodMessage: 3, evilMessage: 0 })
        state = runQuestWith(state, [0, 1, 3, 4, 7], { 7: "fail" })
        expect(state.quests[4]).toMatchObject({
            status: "succeeded",
            result: { success: true, failCount: 0, cards: ["success", "success", "success", "success", "fail"], messengerAid: "good" },
        })
        expect(state.stage).toBe("assassination")
        expect(getPlayerView(state, 5).quests[4].result!.messengerAid).toBe("good")
    })

    it("are used even when they do not change the result, but never without a fail to take away", () => {
        const twoFails = runQuestWith(goodBackup(), [0, 1, 4, 5, 7], { 5: "fail", 7: "fail" })
        expect(twoFails.quests[4]).toMatchObject({ status: "failed", result: { failCount: 1, messengerAid: "good" } })
        expect(twoFails.result).toEqual({ winner: "evil", reason: "threeQuestsFailed" })
        const clean = runQuestWith(goodBackup(), [0, 1, 2, 3, 4])
        expect(clean.quests[4].status).toBe("succeeded")
        expect(clean.quests[4].result).not.toHaveProperty("messengerAid")
    })

    it("two evil messages add a fail", () => {
        const state = runQuestWith(evilBackup(), [0, 1, 2, 3, 4])
        expect(state.quests[4]).toMatchObject({
            status: "failed", result: { success: false, failCount: 1, cards: ["success", "success", "success", "success", "success"], messengerAid: "evil" },
        })
        expect(state.result).toEqual({ winner: "evil", reason: "threeQuestsFailed" })
    })

    it("cancel out when both sides have it", () => {
        let state = quests(eight(),
            [[2, 3, 7], { 2: "goodMessage", 3: "goodMessage", 7: "evilMessage" }],
            [[0, 1, 2, 4], { 2: "goodMessage" }],
            [[0, 1, 5, 7], { 7: "evilMessage" }],
            [[0, 1, 2, 3, 4]])
        expect(getMessageTokens(state)).toEqual({ goodMessage: 3, evilMessage: 2 })
        state = runQuestWith(state, [0, 1, 4, 5, 6], { 5: "fail" })
        expect(state.quests[4]).toMatchObject({ status: "failed", result: { failCount: 1 } })
        expect(state.quests[4].result).not.toHaveProperty("messengerAid")
    })

    it("count the fifth quest's own messages", () => {
        let state = quests(eight(),
            [[2, 3, 4], { 2: "goodMessage", 3: "goodMessage" }],
            [[0, 1, 4, 5], { 5: "fail" }],
            [[0, 1, 2, 4]],
            [[0, 1, 5, 6, 7], { 5: "fail", 6: "fail" }])
        expect(getMessageTokens(state).goodMessage).toBe(2)
        state = runQuestWith(state, [0, 2, 4, 5, 6], { 2: "goodMessage", 5: "fail" })
        expect(state.quests[4]).toMatchObject({ status: "succeeded", result: { failCount: 0, messengerAid: "good" } })
    })

    it("only apply to the fifth quest", () => {
        const state = quests(eight(),
            [[2, 3, 4], { 2: "goodMessage", 3: "goodMessage" }],
            [[0, 1, 3, 4], { 3: "goodMessage" }],
            [[0, 1, 4, 5], { 5: "fail" }])
        expect(state.quests[2]).toMatchObject({ status: "failed", result: { failCount: 1 } })
        expect(state.quests[2].result).not.toHaveProperty("messengerAid")
    })

    it("come before the magic cards, and are not used when they would turn the result against their side", () => {
        const goodTokens = (state = tenWithSorcerers()) => quests(state,
            [[2, 3, 5], { 2: "goodMessage", 3: "goodMessage" }],
            [[0, 2, 5, 7], { 2: "goodMessage", 7: "fail" }],
            [[0, 1, 3, 5]],
            [[0, 1, 7, 8, 9], { 7: "fail", 8: "fail" }])
        // One fail and one magic card: a success. Taking the fail away first would make the magic card fail it.
        const kept = runQuestWith(goodTokens(), [0, 1, 4, 5, 7], { 4: "magic", 7: "fail" })
        expect(kept.quests[4]).toMatchObject({ status: "succeeded", result: { failCount: 1 } })
        expect(kept.quests[4].result).not.toHaveProperty("messengerAid")
        // Two fails and one magic card: taking one away changes nothing, so it is used.
        const used = runQuestWith(goodTokens(), [0, 4, 5, 7, 8], { 4: "magic", 7: "fail", 8: "fail" })
        expect(used.quests[4]).toMatchObject({ status: "succeeded", result: { failCount: 1, messengerAid: "good" } })

        // Evil's added fail would turn a magic-failed quest into a success.
        let evil = quests(tenWithSorcerers(),
            [[0, 1, 9], { 9: "evilMessage" }],
            [[0, 1, 2, 3]],
            [[0, 1, 5, 9], { 9: "evilMessage" }],
            [[0, 1, 2, 3, 5]])
        evil = runQuestWith(evil, [0, 1, 2, 3, 6], { 6: "magic" })
        expect(evil.quests[4]).toMatchObject({ status: "failed", result: { failCount: 0 } })
        expect(evil.quests[4].result).not.toHaveProperty("messengerAid")
    })
})

describe("assassinating the messengers", () => {
    const goodWins = (state = eight()) => quests(state, [[0, 1, 2]], [[0, 1, 2, 3]], [[0, 1, 2, 3]])
    const assassinate = (state: GameState, targets: number[], player = 6) =>
        applyAction(state, { type: "assassinate", player, targets: targets as never })

    it("wins for evil when the assassin names both good messengers", () => {
        const state = goodWins()
        expect(state.stage).toBe("assassination")
        expect(getPendingActions(state)).toEqual([{ type: "assassinate", players: [6] }])
        const hit = assassinate(state, [3, 2])
        expect(hit.result).toEqual({ winner: "evil", reason: "messengersAssassinated" })
        expect(hit.messengerAssassination).toEqual({ assassin: 6, targets: [3, 2] })
        expect(hit).not.toHaveProperty("assassination")
        expect(getWinners(hit)).toEqual([5, 6, 7])
        expect(getPlayerView(hit, 0).messengerAssassination).toEqual({ assassin: 6, targets: [3, 2] })
        expect(getPlayerView(hit).messengerAssassination).toEqual({ assassin: 6, targets: [3, 2] })
    })

    it("wins for good when either is wrong", () => {
        const state = goodWins()
        for (const targets of [[2, 4], [0, 3], [0, 1]]) {
            expect(assassinate(state, targets).result).toEqual({ winner: "good", reason: "messengersMissed" })
        }
        expect(getWinners(assassinate(state, [2, 4]))).toEqual([0, 1, 2, 3, 4])
    })

    it("still lets the assassin name Merlin instead", () => {
        const state = goodWins()
        expect(applyAction(state, { type: "assassinate", player: 6, target: 0 }).result).toEqual({ winner: "evil", reason: "merlinAssassinated" })
        expect(applyAction(state, { type: "assassinate", player: 6, target: 2 }).result).toEqual({ winner: "good", reason: "assassinationMissed" })
    })

    it("needs two different other seats, and not a target as well", () => {
        const state = goodWins()
        for (const targets of [[2, 2], [2, 6], [2], [2, 3, 4], [2, 8], [2, -1], "23"]) {
            expectAvalonError(() => assassinate(state, targets as never), "INVALID_ASSASSINATION_TARGET")
        }
        expectAvalonError(() => applyAction(state, { type: "assassinate", player: 6, target: 0, targets: [2, 3] }), "INVALID_ASSASSINATION_TARGET")
        expectAvalonError(() => assassinate(state, [2, 3], 5), "PLAYER_CANNOT_ACT")
    })

    it("is not possible without the messengers", () => {
        const state = quests(setup(createRule(8)), [[0, 1, 2]], [[0, 1, 2, 3]], [[0, 1, 2, 3]])
        expectAvalonError(() => assassinate(state, [2, 3]), "INVALID_ASSASSINATION_TARGET")
    })

    it("may happen early when early assassination is allowed", () => {
        const state = eight({ allowEarlyAssassination: true })
        expect(assassinate(state, [2, 3]).result).toEqual({ winner: "evil", reason: "messengersAssassinated" })
    })

    it("is open to the recruited untrustworthy servant", () => {
        // 0 merlin, 1 percival, 2 messengerSenior, 3 messengerJunior, 4 untrustworthyServant · 5 morgana, 6 assassin, 7 messengerEvil
        let state = setup(withCharacters(createRule(8), { add: [...MESSENGERS, "untrustworthyServant"] }))
        state = quests(state, [[0, 1, 2]], [[0, 1, 2, 3]], [[0, 1, 2, 3]])
        state = applyAction(state, { type: "recruit", player: 6, target: 4 })
        state = assassinate(state, [2, 3], 4)
        expect(state.result).toEqual({ winner: "evil", reason: "messengersAssassinated" })
        expect(getWinners(state)).toEqual([4, 5, 6, 7])
    })
})

describe("what the messengers know", () => {
    it("the evil messenger is a minion to Merlin and the evil team; the good messengers know nobody", () => {
        const state = eight()
        expect(getPlayerView(state, 0).knownPlayers.map(known => known.seat)).toEqual([5, 6, 7])
        expect(getPlayerView(state, 5).knownPlayers.map(known => known.seat)).toEqual([6, 7])
        expect(getPlayerView(state, 7).knownPlayers.map(known => known.seat)).toEqual([5, 6])
        expect(getPlayerView(state, 2).knownPlayers).toEqual([])
        expect(getPlayerView(state, 3).knownPlayers).toEqual([])
    })

    it("optionally the senior messenger knows the junior one, not the other way round", () => {
        const rule = eightRule({}, true)
        expect(rule.visibility).toContainEqual({ id: "messengerSeniorSeesJunior", viewers: ["messengerSenior"], visible: ["messengerJunior"], revealCharacter: ["messengerJunior"] })
        const state = setup(rule)
        expect(getPlayerView(state, 2).knownPlayers).toEqual([{ seat: 3, via: "messengerSeniorSeesJunior", character: "messengerJunior" }])
        expect(getPlayerView(state, 3).knownPlayers).toEqual([])
        expect(eightRule().visibility.map(visibilityRule => visibilityRule.id)).not.toContain("messengerSeniorSeesJunior")
    })

    it("only the messenger himself sees how many good messages he has left; nobody sees who played them", () => {
        const state = quests(eight(), [[2, 3, 4], { 2: "goodMessage" }])
        expect(getPlayerView(state, 2).goodMessagesLeft).toBe(1)
        expect(getPlayerView(state, 3).goodMessagesLeft).toBe(2)
        for (const seat of [undefined, 0, 4, 7]) {
            const view = getPlayerView(state, seat)
            expect(view).not.toHaveProperty("goodMessagesLeft")
            expect(view).not.toHaveProperty("goodMessages")
        }
    })
})

describe("setting up the messengers", () => {
    it("needs all three messengers", () => {
        for (const add of [["messengerSenior", "messengerJunior"], ["messengerEvil"], ["messengerJunior", "messengerEvil"]] as const) {
            expectAvalonError(() => withCharacters(createRule(8), { add: [...add] }), "INVALID_RULE")
        }
        const rule = eightRule()
        let caught: unknown
        try {
            validateRule({ ...rule, characters: rule.characters.map(key => key === "messengerJunior" ? "loyalServant" : key) })
        } catch (error) {
            caught = error
        }
        expect(caught).toMatchObject({ code: "INVALID_RULE", details: { reason: "messengerCharacters" } })
    })

    it("does not enforce the rulebook's seven players or more", () => {
        expect(() => withCharacters(createRule(7), { add: [...MESSENGERS], remove: ["loyalServant", "loyalServant", "oberon"] })).not.toThrow()
        expect(() => withCharacters(createRule(6), { add: [...MESSENGERS], remove: ["loyalServant", "percival", "morgana"] })).not.toThrow()
    })
})
