import { applyAction, createRule, GameState, getPlayableCards, getPlayerView, getWinners, QuestCardKind, Rule, validateRule, withCharacters } from "../src"
import { expectAvalonError, playKinds, propose, runQuestWith, setup, voteAll } from "./helpers"

// The sorcerer module, added in the 2.4 release.

// 8 players, leader 0: 0 merlin, 1 percival, 2 sorcererGood, 3-4 loyalServant · 5 morgana, 6 assassin, 7 sorcererEvil
const eightRule = (options = {}, hidden = false) => withCharacters(createRule(8, options), { add: ["sorcererGood", "sorcererEvil"], sorcererEvilHidden: hidden })
const eight = (options = {}) => setup(eightRule(options))

const play = (state: GameState, player: number, card: QuestCardKind) => applyAction(state, { type: "playQuestCard", player, card })
const onQuest = (members: number[], state = eight()) => voteAll(propose(state, members), true)

describe("the sorcerers' cards", () => {
    it("both sorcerers may play success or magic, and nobody else may play magic", () => {
        const state = onQuest([2, 5, 7])
        expect(getPlayableCards(state, 2)).toEqual(["success", "magic"])
        expect(getPlayableCards(state, 7)).toEqual(["success", "magic"])
        expect(getPlayableCards(state, 5)).toEqual(["success", "fail"])
        expectAvalonError(() => play(state, 5, "magic"), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => play(onQuest([0, 1, 3]), 0, "magic"), "CARD_NOT_PLAYABLE")
    })

    it("the evil sorcerer may not play fail, nor the good one", () => {
        const state = onQuest([2, 5, 7])
        expectAvalonError(() => play(state, 7, "fail"), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 7, success: false }), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => play(state, 2, "fail"), "GOOD_MUST_SUCCEED")
        expect(play(state, 7, "magic").quests[0].pendingCards).toEqual([{ player: 7, card: "magic" }])
    })

    it("are the same on every quest", () => {
        let state = eight()
        for (let quest = 0; quest < 4; quest++) {
            const members = [2, 7, 5, 0, 1].slice(0, state.quests[quest].teamSize)
            state = onQuest(members, state)
            expect([getPlayableCards(state, 2), getPlayableCards(state, 7)]).toEqual([["success", "magic"], ["success", "magic"]])
            state = playKinds(state, quest === 1 ? { 5: "fail" } : {})
        }
        expect(state.quests.map(quest => quest.status)).toEqual(["succeeded", "failed", "succeeded", "succeeded", "pending"])
    })
})

describe("magic cards", () => {
    it("an odd number reverses the result", () => {
        // The rulebook's examples: success, success, magic fails; success, success, fail, magic succeeds.
        let state = runQuestWith(eight(), [0, 1, 2], { 2: "magic" })
        expect(state.quests[0]).toMatchObject({ status: "failed", result: { success: false, failCount: 0, cards: ["success", "success", "magic"] } })
        state = runQuestWith(state, [0, 1, 5, 7], { 5: "fail", 7: "magic" })
        expect(state.quests[1]).toMatchObject({ status: "succeeded", result: { success: true, failCount: 1, cards: ["success", "success", "fail", "magic"] } })
    })

    it("an even number does not", () => {
        const state = runQuestWith(eight(), [2, 5, 7], { 2: "magic", 5: "fail", 7: "magic" })
        expect(state.quests[0]).toMatchObject({ status: "failed", result: { failCount: 1, cards: ["fail", "magic", "magic"] } })
        const clean = runQuestWith(eight(), [2, 3, 7], { 2: "magic", 7: "magic" })
        expect(clean.quests[0].status).toBe("succeeded")
    })

    it("reverse the fourth quest's two-fail requirement too", () => {
        let state = eight()
        state = runQuestWith(state, [0, 1, 3])
        state = runQuestWith(state, [0, 1, 3, 5], { 5: "fail" })
        state = runQuestWith(state, [0, 1, 3, 4])
        // One fail is not enough for the fourth quest, so it would succeed; the magic card fails it.
        state = runQuestWith(state, [0, 1, 3, 5, 7], { 5: "fail", 7: "magic" })
        expect(state.quests[3]).toMatchObject({ status: "failed", result: { failCount: 1, cards: ["success", "success", "success", "fail", "magic"] } })
    })

    it("count for neither side in the 2.x reading", () => {
        const state = runQuestWith(eight(), [0, 5, 7], { 5: "fail", 7: "magic" })
        expect(getPlayerView(state, 0).quests[0].result).toMatchObject({ success: true, failCount: 1, cards: ["success", "fail", "magic"] })
    })

    it("Excalibur turns a magic card into a success, which cancels the reversal", () => {
        let state = voteAll(propose(eight({ excalibur: true }), [0, 1, 7], 1), true)
        state = playKinds(state, { 7: "magic" })
        state = applyAction(state, { type: "useExcalibur", player: 1, target: 7 })
        expect(state.quests[0]).toMatchObject({
            status: "succeeded",
            result: { success: true, failCount: 0, cards: ["success", "success", "success"], excalibur: { target: 7, originalCard: "magic" } },
        })
        expect(getPlayerView(state, 1).quests[0].result!.excalibur).toEqual({ target: 7, originalCard: "magic" })
        expect(getPlayerView(state, 0).quests[0].result!.excalibur).toEqual({ target: 7 })
    })

    it("Excalibur may switch the evil sorcerer's success into a fail", () => {
        let state = voteAll(propose(eight({ excalibur: true }), [0, 1, 7], 1), true)
        state = playKinds(state)
        state = applyAction(state, { type: "useExcalibur", player: 1, target: 7 })
        expect(state.quests[0].result).toMatchObject({ success: false, failCount: 1, cards: ["success", "success", "fail"] })
    })
})

describe("the sorcerers' visibility", () => {
    const known = (state: GameState, seat: number) => getPlayerView(state, seat).knownPlayers

    it("the evil sorcerer is seen like a minion; the good one sees and is seen by nobody", () => {
        const state = eight()
        expect(known(state, 0)).toEqual([5, 6, 7].map(seat => ({ seat, via: "merlinSeesEvil" })))
        expect(known(state, 5)).toEqual([6, 7].map(seat => ({ seat, via: "evilSeesEvil" })))
        expect(known(state, 7)).toEqual([5, 6].map(seat => ({ seat, via: "evilSeesEvil" })))
        expect(known(state, 2)).toEqual([])
    })

    it("optionally hides the evil sorcerer from the other evil players, not from Merlin", () => {
        const rule = eightRule({}, true)
        const evilSeesEvil = rule.visibility.find(v => v.id === "evilSeesEvil")!
        expect(evilSeesEvil.viewers).toContain("sorcererEvil")
        expect(evilSeesEvil.visible).not.toContain("sorcererEvil")
        const state = setup(rule)
        expect(known(state, 0)).toEqual([5, 6, 7].map(seat => ({ seat, via: "merlinSeesEvil" })))
        expect(known(state, 5)).toEqual([{ seat: 6, via: "evilSeesEvil" }])
        expect(known(state, 6)).toEqual([{ seat: 5, via: "evilSeesEvil" }])
        expect(known(state, 7)).toEqual([5, 6].map(seat => ({ seat, via: "evilSeesEvil" })))
    })

    it("hides an evil sorcerer added earlier, and ignores the option without one", () => {
        const added = withCharacters(createRule(8), { add: ["sorcererGood", "sorcererEvil"] })
        const hidden = withCharacters(added, { add: [], sorcererEvilHidden: true })
        expect(hidden.visibility.find(v => v.id === "evilSeesEvil")!.visible).not.toContain("sorcererEvil")
        expect(withCharacters(createRule(8), { add: ["cleric"], sorcererEvilHidden: true }).visibility).toEqual(withCharacters(createRule(8), { add: ["cleric"] }).visibility)
    })
})

describe("the sorcerer module's rule", () => {
    const reason = (rule: Rule) => {
        try {
            validateRule(rule)
        } catch (error) {
            return (error as { details: { reason: string } }).details.reason
        }
        return "valid"
    }

    it("plays with one sorcerer or both (2.6.1: they no longer have to come together)", () => {
        const rule = eightRule()
        const without = (character: string): Rule => ({ ...rule, characters: rule.characters.map(c => c !== character ? c : c === "sorcererGood" ? "loyalServant" : "minion") })
        expect(reason(rule)).toBe("valid")
        expect(reason(without("sorcererGood"))).toBe("valid")
        expect(reason(without("sorcererEvil"))).toBe("valid")
        expect(withCharacters(createRule(8), { add: ["sorcererGood"] }).characters).toEqual(
            ["merlin", "percival", "sorcererGood", "loyalServant", "loyalServant", "morgana", "assassin", "minion"])
        expect(withCharacters(createRule(8), { add: ["sorcererEvil"] }).characters).toEqual(
            ["merlin", "percival", "loyalServant", "loyalServant", "loyalServant", "morgana", "assassin", "sorcererEvil"])
        expect(setup(without("sorcererEvil")).stage).toBe("teamBuilding")
    })

    it("works from five players", () => {
        const rule = withCharacters(createRule(5), { add: ["sorcererGood", "sorcererEvil"], remove: ["loyalServant", "morgana"] })
        expect(rule.characters).toEqual(["merlin", "percival", "sorcererGood", "sorcererEvil", "assassin"])
        expect(reason(rule)).toBe("valid")
    })
})

// Since 2.6.1 either sorcerer may be played alone.
describe("a single sorcerer", () => {
    const known = (state: GameState, seat: number) => getPlayerView(state, seat).knownPlayers

    it("plays a whole game with only the good sorcerer", () => {
        // 0 merlin, 1 percival, 2 sorcererGood, 3-4 loyalServant · 5 morgana, 6 assassin, 7 minion
        let state = setup(withCharacters(createRule(8), { add: ["sorcererGood"] }))
        expect(known(state, 2)).toEqual([])
        expect(known(state, 0)).toEqual([5, 6, 7].map(seat => ({ seat, via: "merlinSeesEvil" })))
        expect(known(state, 5)).toEqual([6, 7].map(seat => ({ seat, via: "evilSeesEvil" })))

        state = voteAll(propose(state, [2, 5, 6]), true)
        expect([getPlayableCards(state, 2), getPlayableCards(state, 5)]).toEqual([["success", "magic"], ["success", "fail"]])
        expectAvalonError(() => play(state, 5, "magic"), "CARD_NOT_PLAYABLE")
        // A fail and the good sorcerer's magic card: the quest succeeds.
        state = playKinds(state, { 2: "magic", 5: "fail" })
        expect(state.quests[0]).toMatchObject({ status: "succeeded", result: { success: true, failCount: 1 } })
        state = runQuestWith(state, [0, 1, 2, 7], { 7: "fail" })
        state = runQuestWith(state, [0, 1, 2, 3])
        state = runQuestWith(state, [0, 1, 2, 3, 4])
        expect(state.quests.map(quest => quest.status)).toEqual(["succeeded", "failed", "succeeded", "succeeded", "pending"])
        expect(state.stage).toBe("assassination")

        state = applyAction(state, { type: "assassinate", player: 6, target: 1 })
        expect(state.result).toMatchObject({ winner: "good", reason: "assassinationMissed" })
        expect(getWinners(state)).toEqual([0, 1, 2, 3, 4])
    })

    it("plays a whole game with only the evil sorcerer", () => {
        // 0 merlin, 1 percival, 2-4 loyalServant · 5 morgana, 6 assassin, 7 sorcererEvil
        let state = setup(withCharacters(createRule(8), { add: ["sorcererEvil"] }))
        expect(known(state, 0)).toEqual([5, 6, 7].map(seat => ({ seat, via: "merlinSeesEvil" })))
        expect(known(state, 5)).toEqual([6, 7].map(seat => ({ seat, via: "evilSeesEvil" })))
        expect(known(state, 7)).toEqual([5, 6].map(seat => ({ seat, via: "evilSeesEvil" })))

        state = voteAll(propose(state, [0, 1, 7]), true)
        expect(getPlayableCards(state, 7)).toEqual(["success", "magic"])
        expectAvalonError(() => play(state, 7, "fail"), "CARD_NOT_PLAYABLE")
        // The evil sorcerer's magic card alone fails the quest.
        state = playKinds(state, { 7: "magic" })
        expect(state.quests[0]).toMatchObject({ status: "failed", result: { success: false, failCount: 0 } })
        state = runQuestWith(state, [0, 1, 2, 7])
        state = runQuestWith(state, [0, 1, 5, 7], { 5: "fail" })
        // One fail is not enough for the fourth quest; the magic card fails it.
        state = runQuestWith(state, [0, 1, 2, 5, 7], { 5: "fail", 7: "magic" })
        expect(state.quests.map(quest => quest.status)).toEqual(["failed", "succeeded", "failed", "failed", "pending"])
        expect(state.result).toMatchObject({ winner: "evil", reason: "threeQuestsFailed" })
        expect(getWinners(state)).toEqual([5, 6, 7])
    })

    it("hides a lone evil sorcerer from his team with sorcererEvilHidden", () => {
        const state = setup(withCharacters(createRule(8), { add: ["sorcererEvil"], sorcererEvilHidden: true }))
        expect(known(state, 0)).toEqual([5, 6, 7].map(seat => ({ seat, via: "merlinSeesEvil" })))
        expect(known(state, 5)).toEqual([{ seat: 6, via: "evilSeesEvil" }])
        expect(known(state, 7)).toEqual([5, 6].map(seat => ({ seat, via: "evilSeesEvil" })))
    })

    it("works from five players", () => {
        const good = withCharacters(createRule(5), { add: ["sorcererGood"] })
        const evil = withCharacters(createRule(5), { add: ["sorcererEvil"], remove: ["morgana"] })
        expect(good.characters).toEqual(["merlin", "percival", "sorcererGood", "morgana", "assassin"])
        expect(evil.characters).toEqual(["merlin", "percival", "loyalServant", "sorcererEvil", "assassin"])
        expect(setup(good).stage).toBe("teamBuilding")
        expect(setup(evil).stage).toBe("teamBuilding")
    })
})
