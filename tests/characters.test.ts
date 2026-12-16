import {
    applyAction, CharacterKey, createGame, createRule, GameState, getAlignment, getAssassinSeat, getPendingActions,
    getPlayableCards, getPlayerView, Quest, QuestCardKind, Rule, withCharacters
} from "../src"
import { expectAvalonError, propose, runQuest, setup, voteAll } from "./helpers"

// Big Box characters added in the 2.2 release: cleric, untrustworthy servant, lunatic, brute, revealer.

// 8 players: 0 merlin, 1 percival, 2 cleric, 3 untrustworthyServant, 4 loyalServant · 5 morgana, 6 assassin, 7 lunatic
const eightRule = (options = {}) => withCharacters(createRule(8, options), { add: ["cleric", "untrustworthyServant", "lunatic"] })
const eight = (firstLeader = 0, options = {}) => setup(eightRule(options), firstLeader)

// 10 players: 0 merlin, 1 percival, 2-5 loyalServant · 6 brute, 7 morgana, 8 assassin, 9 revealer
const ten = () => setup(withCharacters(createRule(10), { add: ["brute", "revealer"], remove: ["mordred", "oberon"] }))

const play = (state: GameState, player: number, card: QuestCardKind) => applyAction(state, { type: "playQuestCard", player, card })

/** A copy of the game during `quest` of the given quest, with every seat on the team and earlier quests decided. */
const atQuest = (state: GameState, questIndex: number): GameState => ({
    ...state,
    stage: "quest",
    quests: state.quests.map((quest, index): Quest => {
        if (index < questIndex) {
            return { ...quest, status: index % 2 ? "failed" : "succeeded" }
        }
        if (index > questIndex) {
            return { ...quest, status: "pending" }
        }
        const members = state.characters.map((_, seat) => seat)
        return { ...quest, status: "active", teams: [{ leader: 0, members, votes: members.map(() => true), approved: true }], pendingCards: [] }
    }),
})

describe("getPlayableCards", () => {
    // 0 merlin, 1 percival, 2 cleric, 3 untrustworthyServant, 4-5 loyalServant · 6 lunatic, 7 brute, 8 assassin, 9 revealer
    const rule = withCharacters(createRule(10), {
        add: ["cleric", "untrustworthyServant", "lunatic", "brute", "revealer"],
        remove: ["loyalServant", "loyalServant", "mordred", "morgana", "oberon"],
    })
    const both: QuestCardKind[] = ["success", "fail"]
    const matrix: [CharacterKey, QuestCardKind[][]][] = [
        ["merlin", [["success"], ["success"], ["success"], ["success"], ["success"]]],
        ["percival", [["success"], ["success"], ["success"], ["success"], ["success"]]],
        ["cleric", [["success"], ["success"], ["success"], ["success"], ["success"]]],
        ["untrustworthyServant", [["success"], ["success"], ["success"], ["success"], ["success"]]],
        ["loyalServant", [["success"], ["success"], ["success"], ["success"], ["success"]]],
        ["lunatic", [["fail"], ["fail"], ["fail"], ["fail"], ["fail"]]],
        ["brute", [both, both, both, ["success"], ["success"]]],
        ["assassin", [both, both, both, both, both]],
        ["revealer", [both, both, both, both, both]],
    ]

    it.each(matrix)("%s", (character, expected) => {
        const game = setup(rule)
        const seat = game.characters.indexOf(character)
        expect([0, 1, 2, 3, 4].map(questIndex => getPlayableCards(atQuest(game, questIndex), seat))).toEqual(expected)
    })

    it("is empty off the team, outside the quest stage and once the seat has played", () => {
        let state = voteAll(propose(eight(), [0, 5, 7]), true)
        expect(getPlayableCards(state, 1)).toEqual([])
        expect(getPlayableCards(state, 5)).toEqual(["success", "fail"])
        state = play(state, 5, "fail")
        expect(getPlayableCards(state, 5)).toEqual([])
        expect(getPlayableCards(eight(), 5)).toEqual([])
        expectAvalonError(() => getPlayableCards(state, 8), "INVALID_PLAYER")
    })

    it("follows the Lancelots' current alignment", () => {
        // 7 players: 3 lancelotGood, 6 lancelotEvil; the first card switches them.
        const game = setup(createRule(7, { lancelot: "rule2" }))
        const unswitched = { ...game, lancelotDeck: { cards: [false, true, false, false, true], revealed: 1 } }
        const switched = { ...game, lancelotDeck: { cards: [true, false, false, false, false], revealed: 1 } }
        expect(getPlayableCards(atQuest(unswitched, 0), 3)).toEqual(["success"])
        expect(getPlayableCards(atQuest(unswitched, 0), 6)).toEqual(["success", "fail"])
        expect(getPlayableCards(atQuest(switched, 0), 3)).toEqual(["success", "fail"])
        expect(getPlayableCards(atQuest(switched, 0), 6)).toEqual(["success"])
    })
})

describe("playQuestCard by kind", () => {
    const onQuest = (members: number[]) => voteAll(propose(eight(), members), true)

    it("records the kind of card", () => {
        const state = play(onQuest([0, 5, 7]), 5, "success")
        expect(state.quests[0].pendingCards).toEqual([{ player: 5, card: "success" }])
    })

    it("only accepts cards the seat may play", () => {
        const state = onQuest([2, 3, 7])
        expectAvalonError(() => play(state, 7, "success"), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 7, success: true }), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => play(state, 7, "magic"), "CARD_NOT_PLAYABLE")
        expectAvalonError(() => play(state, 3, "fail"), "GOOD_MUST_SUCCEED")
        expectAvalonError(() => play(state, 2, "fail"), "GOOD_MUST_SUCCEED")
        expectAvalonError(() => play(state, 2, "rogueFail"), "CARD_NOT_PLAYABLE")
        expect(play(state, 7, "fail").quests[0].pendingCards).toEqual([{ player: 7, card: "fail" }])
    })

    it("reports the playable cards", () => {
        let caught: unknown
        try {
            play(onQuest([2, 3, 7]), 7, "success")
        } catch (error) {
            caught = error
        }
        expect((caught as { details: unknown }).details).toEqual({ player: 7, card: "success", playable: ["fail"] })
    })

    it("validates the card", () => {
        const state = onQuest([0, 5, 7])
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 5, card: "joker" as never }), "INVALID_QUEST_CARD")
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 5, card: "fail", success: true }), "INVALID_QUEST_CARD")
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 5, card: "magic", success: false }), "INVALID_QUEST_CARD")
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 5 }), "INVALID_VOTE")
        expect(applyAction(state, { type: "playQuestCard", player: 5, card: "fail", success: false }).quests[0].pendingCards)
            .toEqual([{ player: 5, card: "fail" }])
    })

    it("stops the brute from failing after the third quest", () => {
        let state = ten()
        state = runQuest(state, [0, 1, 6], [6])
        state = runQuest(state, [0, 1, 2, 6], [6])
        state = runQuest(state, [0, 1, 2, 6])
        expect(state.quests.map(quest => quest.status)).toEqual(["failed", "failed", "succeeded", "active", "pending"])
        state = voteAll(propose(state, [0, 1, 2, 3, 6]), true)
        expectAvalonError(() => play(state, 6, "fail"), "CARD_NOT_PLAYABLE")
        expect(() => play(state, 6, "success")).not.toThrow()
    })
})

describe("the revealer", () => {
    it("is revealed to everyone once the second quest fails", () => {
        let state = ten()
        state = runQuest(state, [0, 1, 6], [6])
        expect(state.revealer).toBeUndefined()
        state = runQuest(state, [0, 1, 2, 9])
        expect(state.revealer).toBeUndefined()
        state = runQuest(state, [0, 1, 2, 9], [9])
        expect(state.revealer).toEqual({ seat: 9, afterQuest: 2 })
        expect(getPlayerView(state).revealer).toEqual({ seat: 9, afterQuest: 2 })
        expect(getPlayerView(state, 0).revealer).toEqual({ seat: 9, afterQuest: 2 })
    })

    it("is not recorded without a revealer in play", () => {
        let state = eight()
        state = runQuest(state, [0, 1, 7], [7])
        state = runQuest(state, [0, 1, 5, 7], [7])
        expect(state).not.toHaveProperty("revealer")
    })
})

describe("the cleric", () => {
    it("learns the first leader's alignment", () => {
        expect(eight(5).startInfo).toEqual([{ id: "clericSeesFirstLeader", viewer: 2, seat: 5, alignment: "evil" }])
        expect(eight(1).startInfo).toEqual([{ id: "clericSeesFirstLeader", viewer: 2, seat: 1, alignment: "good" }])
        expect(getPlayerView(eight(5), 2).startInfo).toEqual([{ id: "clericSeesFirstLeader", seat: 5, alignment: "evil" }])
    })

    it("is the only one told", () => {
        const state = eight(5)
        expect([0, 1, 3, 4, 5, 6, 7].map(seat => getPlayerView(state, seat).startInfo)).toEqual(Array(7).fill(undefined))
        expect(getPlayerView(state).startInfo).toBeUndefined()
        expect(setup(createRule(8))).not.toHaveProperty("startInfo")
    })

    it("learns the alignment dealt, before any Lancelot card", () => {
        // 7 players with Lancelot rule2: the first card is revealed as the first quest starts.
        const rule = withCharacters(createRule(7, { lancelot: "rule2" }), { add: ["cleric"] })
        const state = createGame(rule, { characters: rule.characters, firstLeader: 3, random: () => 0 })
        expect(getAlignment(state, 3)).toBe("evil")
        expect(state.startInfo).toEqual([{ id: "clericSeesFirstLeader", viewer: 2, seat: 3, alignment: "good" }])
    })
})

describe("the untrustworthy servant", () => {
    const known = (state: GameState, seat: number) => getPlayerView(state, seat).knownPlayers

    it("looks evil to Merlin and knows the assassin; evil players do not know him", () => {
        const state = eight()
        expect(known(state, 0)).toEqual([3, 5, 6, 7].map(seat => ({ seat, via: "merlinSeesEvil" })))
        expect(known(state, 3)).toEqual([{ seat: 6, via: "untrustworthyServantSeesAssassin" }])
        expect(known(state, 5)).toEqual([6, 7].map(seat => ({ seat, via: "evilSeesEvil" })))
        expect(known(state, 7)).toEqual([5, 6].map(seat => ({ seat, via: "evilSeesEvil" })))
    })
})

describe("recruitment", () => {
    const afterThreeWins = (state = eight()) => {
        state = runQuest(state, [0, 1, 2])
        state = runQuest(state, [0, 1, 2, 3])
        return runQuest(state, [0, 1, 2, 4])
    }

    it("comes after three successful quests, before the assassination", () => {
        const state = afterThreeWins()
        expect(state.stage).toBe("recruitment")
        expect(getPendingActions(state)).toEqual([{ type: "recruit", players: [6] }])
        expect(getPlayerView(state, 0).pendingActions).toEqual([{ type: "recruit", players: [6] }])
        expectAvalonError(() => applyAction(state, { type: "assassinate", player: 6, target: 0 }), "INVALID_STAGE")
    })

    it("only the assassin recruits, naming another seat", () => {
        const state = afterThreeWins()
        expectAvalonError(() => applyAction(state, { type: "recruit", player: 5, target: 3 }), "PLAYER_CANNOT_ACT")
        expectAvalonError(() => applyAction(state, { type: "recruit", player: 6, target: 6 }), "INVALID_RECRUITMENT_TARGET")
        expectAvalonError(() => applyAction(state, { type: "recruit", player: 6, target: 8 }), "INVALID_RECRUITMENT_TARGET")
        expectAvalonError(() => applyAction(eight(), { type: "recruit", player: 6, target: 3 }), "INVALID_STAGE")
    })

    it("turns the untrustworthy servant evil when found, and he assassinates", () => {
        let state = applyAction(afterThreeWins(), { type: "recruit", player: 6, target: 3 })
        expect(state.recruitment).toEqual({ assassin: 6, target: 3, recruited: true })
        expect(state.stage).toBe("assassination")
        expect(getAlignment(state, 3)).toBe("evil")
        expect(getAssassinSeat(state)).toBe(3)
        expect(getPendingActions(state)).toEqual([{ type: "assassinate", players: [3] }])
        expect(getPlayerView(state, 3)).toMatchObject({ alignment: "evil", recruitment: { assassin: 6, target: 3, recruited: true } })
        expect(getPlayerView(state).recruitment).toEqual({ assassin: 6, target: 3, recruited: true })

        expectAvalonError(() => applyAction(state, { type: "assassinate", player: 6, target: 0 }), "PLAYER_CANNOT_ACT")
        state = applyAction(state, { type: "assassinate", player: 3, target: 0 })
        expect(state.assassination).toEqual({ assassin: 3, target: 0 })
        expect(state.result).toEqual({ winner: "evil", reason: "merlinAssassinated" })
    })

    it("leaves the assassination to the assassin when the guess is wrong", () => {
        let state = applyAction(afterThreeWins(), { type: "recruit", player: 6, target: 4 })
        expect(state.recruitment).toEqual({ assassin: 6, target: 4, recruited: false })
        expect(getAlignment(state, 3)).toBe("good")
        expect(getPendingActions(state)).toEqual([{ type: "assassinate", players: [6] }])
        state = applyAction(state, { type: "assassinate", player: 6, target: 1 })
        expect(state.result).toEqual({ winner: "good", reason: "assassinationMissed" })
    })

    it("offers no early assassination while the assassin recruits", () => {
        const state = afterThreeWins(eight(0, { allowEarlyAssassination: true }))
        expect(getPendingActions(state)).toEqual([{ type: "recruit", players: [6] }])
    })

    it("is skipped when there is nobody to assassinate", () => {
        const rule = eightRule()
        const noMerlin: Rule = { ...rule, characters: rule.characters.map(c => c === "merlin" ? "loyalServant" : c) }
        const state = afterThreeWins(setup(noMerlin))
        expect(state.result).toEqual({ winner: "good", reason: "threeQuestsSucceeded" })
        expect(state).not.toHaveProperty("recruitment")
    })

    it("is skipped without the untrustworthy servant", () => {
        const state = afterThreeWins(setup(withCharacters(createRule(8), { add: ["cleric"] })))
        expect(state.stage).toBe("assassination")
    })
})

describe("withCharacters", () => {
    it("replaces loyal servants and minions, and updates the visibility rules", () => {
        const base = createRule(8)
        const rule = withCharacters(base, { add: ["cleric", "untrustworthyServant", "lunatic"] })
        expect(rule.characters).toEqual(["merlin", "percival", "cleric", "untrustworthyServant", "loyalServant", "morgana", "assassin", "lunatic"])
        expect(rule.visibility).toEqual([
            { id: "merlinSeesEvil", viewers: ["merlin"], visible: ["morgana", "minion", "assassin", "oberon", "lancelotEvil", "untrustworthyServant", "lunatic"] },
            { id: "percivalSeesMerlinAndMorgana", viewers: ["percival"], visible: ["merlin", "morgana"] },
            {
                id: "evilSeesEvil",
                viewers: ["morgana", "assassin", "mordred", "minion", "lunatic"],
                visible: ["morgana", "assassin", "mordred", "minion", "lancelotEvil", "lunatic"],
                revealCharacter: ["lancelotEvil"],
            },
            { id: "untrustworthyServantSeesAssassin", viewers: ["untrustworthyServant"], visible: ["assassin"] },
        ])
        // The given rule is untouched.
        expect(base).toEqual(createRule(8))
    })

    it("takes out the characters named in remove", () => {
        const rule = withCharacters(createRule(7), { add: ["lunatic", "cleric"], remove: ["oberon", "loyalServant"] })
        expect(rule.characters).toEqual(["merlin", "percival", "cleric", "loyalServant", "morgana", "assassin", "lunatic"])
    })

    it("shows the untrustworthy servant whoever assassinates", () => {
        // In the 10-player Lancelot preset Morgana assassinates.
        const rule = withCharacters(createRule(10, { lancelot: "rule1" }), { add: ["untrustworthyServant"] })
        expect(rule.visibility.find(v => v.id === "untrustworthyServantSeesAssassin")!.visible).toEqual(["morgana"])
    })

    it("does not repeat visibility entries", () => {
        const once = withCharacters(createRule(8), { add: ["lunatic"] })
        const twice = withCharacters(once, { add: ["untrustworthyServant"] })
        const again = withCharacters(twice, { add: ["brute"], remove: ["lunatic"] })
        expect(again.visibility.filter(v => v.id === "untrustworthyServantSeesAssassin")).toHaveLength(1)
        expect(again.visibility[0].visible.filter(key => key === "lunatic")).toHaveLength(1)
    })

    it("rejects changes it cannot make", () => {
        const reason = (fn: () => unknown) => {
            try {
                fn()
            } catch (error) {
                return error
            }
            return undefined
        }
        expect(reason(() => withCharacters(createRule(7), { add: ["lunatic"] }))).toMatchObject({ code: "INVALID_RULE", details: { reason: "noReplaceableCharacter" } })
        expect(reason(() => withCharacters(createRule(8), { add: ["lunatic"], remove: ["oberon"] }))).toMatchObject({ details: { reason: "removedCharacterNotInPlay" } })
        expect(reason(() => withCharacters(createRule(8), { add: ["lunatic"], remove: ["loyalServant"] }))).toMatchObject({ details: { reason: "alignmentCountChanged" } })
        expect(reason(() => withCharacters(createRule(8), { add: [], remove: ["minion"] }))).toMatchObject({ details: { reason: "alignmentCountChanged" } })
        expect(reason(() => withCharacters(createRule(8), { add: ["joker" as never] }))).toMatchObject({ details: { reason: "unknownCharacter" } })
        expect(reason(() => withCharacters(createRule(8), { add: ["cleric", "cleric"] }))).toMatchObject({ details: { reason: "duplicateCharacter" } })
        expect(reason(() => withCharacters(createRule(8), { add: ["lunatic"], remove: ["assassin"] }))).toMatchObject({ details: { reason: "assassin" } })
    })
})
