import {
    applyAction, createGame, GameAction, GameState, getLegacyQuestCards, getMessageTokens, getPendingActions, getPlayerView,
    getRogueTokens, getWinners, Rule, STATE_VERSION, upgradeState
} from "../src"
import fixture from "./fixtures/state-2.1.0.json"
import fixture220 from "./fixtures/state-2.2.0.json"
import fixture230 from "./fixtures/state-2.3.0.json"
import fixture240 from "./fixtures/state-2.4.0.json"
import fixture250 from "./fixtures/state-2.5.0.json"
import { expectAvalonError } from "./helpers"

// A 7-player game with Lady of the Lake and Excalibur, played and saved by 2.1.0 (state version 2).
const rule = fixture.rule as Rule
const actions = fixture.actions as GameAction[]
const midQuest = fixture.midQuest as unknown as GameState
const final = fixture.final as unknown as GameState
const replay = (state: GameState, moves: GameAction[]) => moves.reduce(applyAction, state)

describe("compatibility with 2.1.0", () => {
    it("plays the same game from the same moves, given as success booleans", () => {
        const start = createGame(rule, { characters: rule.characters, firstLeader: 0 })
        expect(replay(start, actions.slice(0, fixture.midQuestAfter))).toEqual(upgradeState(midQuest))
        expect(replay(start, actions)).toEqual(upgradeState(final))
    })

    it("carries on a game saved by 2.1.0 in the middle of a quest", () => {
        expect(midQuest.version).toBe(2)
        const next = applyAction(midQuest, actions[fixture.midQuestAfter])
        expect(next.version).toBe(STATE_VERSION)
        expect(replay(midQuest, actions.slice(fixture.midQuestAfter))).toEqual(upgradeState(final))
    })

    it("reads the same results as 2.1.0", () => {
        const upgraded = upgradeState(final)
        upgraded.quests.forEach((quest, index) => {
            const legacy = final.quests[index].result as unknown as { cards: boolean[] } | undefined
            expect(quest.result && getLegacyQuestCards(quest.result)).toEqual(legacy?.cards)
        })
        expect(upgraded.result).toEqual(final.result)
        expect(upgraded.quests.map(quest => [quest.status, quest.result?.success, quest.result?.failCount]))
            .toEqual(final.quests.map(quest => [quest.status, quest.result?.success, quest.result?.failCount]))
    })

    it("shows players the same view of a saved state as of its upgrade", () => {
        for (const seat of [undefined, 0, 1, 2, 3, 4, 5, 6]) {
            expect(getPlayerView(midQuest, seat)).toEqual(getPlayerView(upgradeState(midQuest), seat))
        }
        expect(getPendingActions(midQuest)).toEqual(getPendingActions(upgradeState(midQuest)))
    })
})

describe("compatibility with 2.2.0", () => {
    // An 8-player Big Box game (cleric, untrustworthy servant, lunatic) with the classic Lady of the Lake
    // (`ladyOfTheLake: true`) and Excalibur, played and saved by 2.2.0 (state version 3).
    const rule = fixture220.rule as Rule
    const actions = fixture220.actions as GameAction[]
    const midQuest = fixture220.midQuest as unknown as GameState
    const final = fixture220.final as unknown as GameState

    it("plays the same game from the same moves", () => {
        const start = createGame(rule, { characters: rule.characters, firstLeader: 0 })
        expect(replay(start, actions.slice(0, fixture220.midQuestAfter))).toEqual(midQuest)
        expect(replay(start, actions)).toEqual(final)
    })

    it("carries on a game saved by 2.2.0 in the middle of a quest", () => {
        expect(midQuest.version).toBe(STATE_VERSION)
        expect(replay(midQuest, actions.slice(fixture220.midQuestAfter))).toEqual(final)
    })

    it("keeps the classic Lady of the Lake for ladyOfTheLake: true", () => {
        expect(rule.ladyOfTheLake).toBe(true)
        expect(final.ladyOfTheLake!.uses.every(use => use.alignment !== undefined)).toBe(true)
        expect(final).not.toHaveProperty("loyaltyChecks")
        expect(getPlayerView(final, 3).ladyOfTheLake).toEqual(final.ladyOfTheLake)
    })
})

describe("compatibility with 2.3.0", () => {
    // An 8-player Big Box game (troublemaker, cleric, trickster) with the Lady of the Lake using loyalty cards and
    // Excalibur, played and saved by the published 2.3.0 build.
    const rule = fixture230.rule as Rule
    const actions = fixture230.actions as GameAction[]
    const midQuest = fixture230.midQuest as unknown as GameState
    const final = fixture230.final as unknown as GameState

    it("plays the same game from the same moves", () => {
        const start = createGame(rule, { characters: rule.characters, firstLeader: 0 })
        expect(replay(start, actions.slice(0, fixture230.midQuestAfter))).toEqual(midQuest)
        expect(replay(start, actions)).toEqual(final)
    })

    it("carries on a game saved by 2.3.0 in the middle of a quest", () => {
        expect(replay(midQuest, actions.slice(fixture230.midQuestAfter))).toEqual(final)
    })

    it("asks for no watch token and shows the same views", () => {
        expect(actions.some(action => (action.type as string) === "giveWatchToken")).toBe(false)
        expect(final.loyaltyChecks).toEqual([
            { source: "ladyOfTheLake", viewer: 7, target: 2, shown: "evil" },
            { source: "ladyOfTheLake", viewer: 2, target: 3, shown: "good" },
        ])
        expect(getPlayerView(midQuest, 2).loyaltyChecks).toEqual(final.loyaltyChecks!.slice(0, 1))
        expect(getPlayerView(midQuest, 3).loyaltyChecks).toEqual([{ source: "ladyOfTheLake", viewer: 7, target: 2 }])
    })
})

describe("compatibility with 2.4.0", () => {
    // A 10-player Big Box game with both sorcerers (the evil one hidden), both rogues, the Lady of the Lake using
    // loyalty cards and Excalibur, played and saved by 2.4.0 (built from the v2.4.0 tag). Good wins after the fifth
    // quest: a partial victory for the good rogue.
    const rule = fixture240.rule as Rule
    const actions = fixture240.actions as GameAction[]
    const midQuest = fixture240.midQuest as unknown as GameState
    const final = fixture240.final as unknown as GameState

    it("plays the same game from the same moves", () => {
        const start = createGame(rule, { characters: rule.characters, firstLeader: 0 })
        expect(replay(start, actions.slice(0, fixture240.midQuestAfter))).toEqual(midQuest)
        expect(replay(start, actions)).toEqual(final)
    })

    it("carries on a game saved by 2.4.0 in the middle of a quest", () => {
        expect(midQuest.quests[2].pendingCards).toEqual([{ player: 2, card: "magic" }])
        expect(replay(midQuest, actions.slice(fixture240.midQuestAfter))).toEqual(final)
    })

    it("reads the same results", () => {
        expect(rule).not.toHaveProperty("ambush")
        expect(final.result).toEqual({ winner: "good", reason: "assassinationMissed", partialWinner: 3 })
        expect(getWinners(final)).toEqual([0, 1, 2, 3, 4, 5])
        expect(getRogueTokens(final)).toEqual({ rogueSuccess: 2, rogueFail: 1 })
        expect(getMessageTokens(final)).toEqual({ goodMessage: 0, evilMessage: 0 })
        expect(final.quests[2].result).toEqual({
            success: false, failCount: 1, cards: ["success", "success", "success", "fail"], excalibur: { target: 2, originalCard: "magic" },
        })
        expect(getPlayerView(final, 3)).not.toHaveProperty("goodMessagesLeft")
    })
})

describe("compatibility with 2.5.0", () => {
    // A 10-player Big Box game with the three messengers (the senior seeing the junior), the ambush, the Lady of the
    // Lake using loyalty cards and Excalibur, played and saved by the published 2.5.0. Both sides earn the messengers'
    // aid, which cancels out; the assassin then names the messengers and misses.
    const rule = fixture250.rule as Rule
    const actions = fixture250.actions as GameAction[]
    const midQuest = fixture250.midQuest as unknown as GameState
    const final = fixture250.final as unknown as GameState

    it("plays the same game from the same moves", () => {
        const start = createGame(rule, { characters: rule.characters, firstLeader: 0 })
        expect(replay(start, actions.slice(0, fixture250.midQuestAfter))).toEqual(midQuest)
        expect(replay(start, actions)).toEqual(final)
    })

    it("carries on a game saved by 2.5.0 in the middle of a quest", () => {
        expect(midQuest.quests[2].pendingCards).toEqual([{ player: 0, card: "success" }])
        expect(replay(midQuest, actions.slice(fixture250.midQuestAfter))).toEqual(final)
    })

    it("reads the same results", () => {
        expect(rule).not.toHaveProperty("plotCards")
        expect(final).not.toHaveProperty("plot")
        expect(final.result).toEqual({ winner: "good", reason: "messengersMissed" })
        expect(getMessageTokens(final)).toEqual({ goodMessage: 4, evilMessage: 2 })
        expect(final.quests.map(quest => quest.result!.ambush!.target)).toEqual([0, 3, 2, 2, 2])
        expect(final.quests[4].result).not.toHaveProperty("messengerAid")
        expect(getPlayerView(final, 3)).not.toHaveProperty("plot")
    })
})

describe("upgradeState", () => {
    it("records version 2 cards by kind", () => {
        const upgraded = upgradeState(midQuest)
        expect(upgraded.version).toBe(STATE_VERSION)
        expect(upgraded.quests[2].pendingCards).toEqual([{ player: 3, card: "success" }, { player: 5, card: "fail" }])
        expect(upgraded.quests[1].result).toEqual({ success: true, failCount: 0, cards: ["success", "success", "success"], excalibur: { target: 4, originalCard: "fail" } })
    })

    it("leaves the given state alone, and current states as they are", () => {
        const snapshot = JSON.stringify(midQuest)
        upgradeState(midQuest)
        expect(JSON.stringify(midQuest)).toBe(snapshot)
        const current = upgradeState(midQuest)
        expect(upgradeState(current)).toBe(current)
    })

    it("rejects anything else", () => {
        expectAvalonError(() => upgradeState({ ...midQuest, version: 1 } as never), "INVALID_STATE")
        expectAvalonError(() => upgradeState(null as never), "INVALID_STATE")
        expectAvalonError(() => getPlayerView({ version: 4 } as never), "INVALID_STATE")
    })
})
