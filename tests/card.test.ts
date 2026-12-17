import { getLegacyQuestCards, isQuestCardKind, QUEST_CARDS, QuestCardKind } from "../src"
import { sortQuestCards, switchQuestCard, tallyQuestCards } from "../src/card"

describe("QUEST_CARDS", () => {
    it("says how each kind of card counts", () => {
        expect(Object.entries(QUEST_CARDS).map(([kind, { counts }]) => [kind, counts])).toEqual([
            ["success", "success"],
            ["fail", "fail"],
            ["rogueSuccess", "success"],
            ["rogueFail", "fail"],
            ["magic", null],
            ["goodMessage", "success"],
            ["evilMessage", "fail"],
        ])
    })

    it("recognises the kinds", () => {
        expect(isQuestCardKind("magic")).toBe(true)
        expect(isQuestCardKind("toString")).toBe(false)
        expect(isQuestCardKind(true)).toBe(false)
    })
})

describe("tallyQuestCards", () => {
    it("counts every card that counts as a fail", () => {
        expect(tallyQuestCards(["success", "fail"], 1)).toEqual({ success: false, failCount: 1 })
        expect(tallyQuestCards(["success", "fail", "success", "success"], 2)).toEqual({ success: true, failCount: 1 })
        expect(tallyQuestCards(["rogueSuccess", "goodMessage", "success"], 1)).toEqual({ success: true, failCount: 0 })
        expect(tallyQuestCards(["rogueFail", "evilMessage", "fail"], 2)).toEqual({ success: false, failCount: 3 })
    })

    it("reverses the result for an odd number of magic cards", () => {
        // The rulebook's examples.
        expect(tallyQuestCards(["success", "fail", "magic"], 1)).toEqual({ success: true, failCount: 1 })
        expect(tallyQuestCards(["fail", "magic", "magic"], 1)).toEqual({ success: false, failCount: 1 })
        expect(tallyQuestCards(["success", "success", "magic"], 1)).toEqual({ success: false, failCount: 0 })
    })
})

describe("sortQuestCards", () => {
    it("lists cards in the fixed QUEST_CARDS order, whoever played them", () => {
        const played: QuestCardKind[] = ["evilMessage", "fail", "magic", "success", "rogueSuccess", "fail"]
        expect(sortQuestCards(played)).toEqual(["success", "fail", "fail", "rogueSuccess", "magic", "evilMessage"])
        expect(played[0]).toBe("evilMessage")
    })
})

describe("switchQuestCard", () => {
    it("turns a success into a fail and back", () => {
        expect(switchQuestCard("success")).toBe("fail")
        expect(switchQuestCard("fail")).toBe("success")
    })

    it("swaps any other card for a standard card that counts the other way", () => {
        expect(switchQuestCard("rogueSuccess")).toBe("fail")
        expect(switchQuestCard("rogueFail")).toBe("success")
        expect(switchQuestCard("goodMessage")).toBe("fail")
        expect(switchQuestCard("evilMessage")).toBe("success")
        // A magic card counts as neither: it becomes a success, which cancels its reversal.
        expect(switchQuestCard("magic")).toBe("success")
    })
})

describe("getLegacyQuestCards", () => {
    it("reads a result as 2.x booleans, successes first", () => {
        expect(getLegacyQuestCards({ cards: ["success", "fail", "success"] })).toEqual([true, true, false])
        expect(getLegacyQuestCards({ cards: ["rogueFail", "goodMessage", "magic"] })).toEqual([true, false])
    })

    it("passes the boolean cards of a version 2 state through", () => {
        expect(getLegacyQuestCards({ cards: [false, true] as never })).toEqual([true, false])
    })
})
