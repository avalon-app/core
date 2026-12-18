import {
    applyAction, areLancelotsSwitched, createGame, createRule, GameState, getAlignment, getCurrentQuestIndex, getCurrentTeam,
    getMessageTokens, getPendingActions, getPlayableCards, getPlayerView, getPlotDeck, getPlotDrawCount, getPlotTargets,
    getPlotWindow, getRogueTokens, getScore, getShowableLoyalty, getWinners, LancelotVariant, PLOT_CARDS, PlotCardKind,
    QuestCardKind, Rule, withCharacters
} from "../src"
import {
    expectAvalonError, giveWatch, playCards, playKinds, propose, rejectTeam, runQuest, seededRandom, setup, voteAll
} from "./helpers"

// 7 players with Lancelot, leader 0:
// 0 merlin, 1 percival, 2 loyalServant, 3 lancelotGood (good) · 4 morgana, 5 assassin, 6 lancelotEvil (evil)
const lancelotGame = (variant: LancelotVariant, cards: boolean[], options: { ladyOfTheLake?: boolean } = {}): GameState => {
    const state = setup(createRule(7, { lancelot: variant, ...options }))
    return { ...state, lancelotDeck: { cards, revealed: state.lancelotDeck!.revealed } }
}

describe("Lancelot rule1", () => {
    it("reveals one card per team-building phase from the third quest on, until the pile runs out", () => {
        let state = lancelotGame("rule1", [true, false, false, false, true])
        state = runQuest(state, [0, 4], [4])
        state = runQuest(state, [0, 1, 2])
        // Quest 3, team-building 1: card #1 (switch).
        expect(state.lancelotDeck!.revealed).toBe(1)
        expect(getAlignment(state, 3)).toBe("evil")
        expect(getAlignment(state, 6)).toBe("good")

        // Re-proposals reveal cards #2-#4 (no switch); the switch persists.
        state = rejectTeam(state, [0, 1, 2])
        state = rejectTeam(state, [0, 1, 2])
        state = rejectTeam(state, [0, 1, 2])
        expect(state.lancelotDeck!.revealed).toBe(4)
        expect(areLancelotsSwitched(state)).toBe(true)

        // Quest 4 starts: card #5 (switch back).
        state = runQuest(state, [0, 1, 4], [4])
        expect(state.lancelotDeck!.revealed).toBe(5)
        expect(getAlignment(state, 3)).toBe("good")

        // The pile is exhausted.
        state = rejectTeam(state, [0, 1, 2, 3])
        expect(state.lancelotDeck!.revealed).toBe(5)
        expect(getAlignment(state, 3)).toBe("good")
    })

    it("judges quest cards by the current alignment", () => {
        let state = lancelotGame("rule1", [true, false, false, false, false])
        state = runQuest(state, [0, 4], [4])
        state = runQuest(state, [0, 1, 2])
        state = voteAll(propose(state, [0, 3, 6]), true)
        // The switched lancelotEvil is now good; lancelotGood is now evil and may fail.
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 6, success: false }), "GOOD_MUST_SUCCEED")
        expect(() => applyAction(state, { type: "playQuestCard", player: 3, success: false })).not.toThrow()
    })

    it("lets the Lady of the Lake see the alignment at the time of use", () => {
        let state = lancelotGame("rule1", [true, false, false, false, false], { ladyOfTheLake: true })
        state = runQuest(state, [0, 4], [4])
        state = runQuest(state, [0, 1, 2])
        expect(state.stage).toBe("ladyOfTheLake")
        // Before quest 3 starts, lancelotGood is still good; the switch comes right after.
        state = applyAction(state, { type: "useLadyOfTheLake", player: 6, target: 3 })
        expect(state.ladyOfTheLake!.uses[0].alignment).toBe("good")
        expect(getAlignment(state, 3)).toBe("evil")
    })
})

describe("Lancelot rule2", () => {
    it("reveals one card as each quest starts, including the first", () => {
        let state = lancelotGame("rule2", [false, true, false, false, true])
        expect(state.lancelotDeck!.revealed).toBe(1)
        expect(areLancelotsSwitched(state)).toBe(false)

        state = runQuest(state, [0, 1])
        expect(state.lancelotDeck!.revealed).toBe(2)
        expect(areLancelotsSwitched(state)).toBe(true)

        // Re-proposals do not reveal cards.
        state = rejectTeam(state, [0, 1, 2])
        expect(state.lancelotDeck!.revealed).toBe(2)

        state = runQuest(state, [0, 1, 4], [4])
        state = runQuest(state, [0, 1, 4], [4])
        state = runQuest(state, [0, 1, 2, 4])
        expect(getScore(state)).toEqual({ succeeded: 2, failed: 2 })
        expect(state.lancelotDeck!.revealed).toBe(5)
        expect(areLancelotsSwitched(state)).toBe(false)
    })
})

describe("Lancelot rule3", () => {
    it("never switches", () => {
        let state = setup(createRule(7, { lancelot: "rule3" }))
        state = runQuest(state, [0, 4], [4])
        state = runQuest(state, [0, 1, 2])
        state = rejectTeam(state, [0, 1, 2])
        expect(state.lancelotDeck).toBeUndefined()
        expect(getAlignment(state, 3)).toBe("good")
        expect(getAlignment(state, 6)).toBe("evil")
    })
})

describe("a full game with every module", () => {
    it("plays from the first proposal to the assassination", () => {
        // 7 players, leader 0, Lady starts with seat 6:
        // 0 merlin, 1 percival, 2-3 loyalServant · 4 morgana, 5 assassin, 6 oberon
        let state = setup(createRule(7, { ladyOfTheLake: true, excalibur: true }))
        expect(state.ladyOfTheLake!.holder).toBe(6)

        // Quest 1: approved, both succeed, Excalibur declined.
        state = runQuest(state, [0, 1], [], 1)
        expect(state.stage).toBe("excalibur")
        state = applyAction(state, { type: "useExcalibur", player: 1, target: null })
        expect(state.quests[0].status).toBe("succeeded")
        expect(state.leader).toBe(1)

        // Quest 2: first team rejected; second team approved; Excalibur turns Morgana's fail into a success.
        state = voteAll(propose(state, [1, 2, 4], 4), false)
        expect(state.leader).toBe(2)
        state = runQuest(state, [2, 3, 4], [4], 3)
        state = applyAction(state, { type: "useExcalibur", player: 3, target: 4 })
        expect(state.quests[1].result).toEqual({ success: true, failCount: 0, cards: ["success", "success", "success"], excalibur: { target: 4, originalCard: "fail" } })

        // Lady of the Lake: Oberon examines Morgana.
        expect(getPendingActions(state)).toEqual([{ type: "useLadyOfTheLake", players: [6] }])
        state = applyAction(state, { type: "useLadyOfTheLake", player: 6, target: 4 })
        expect(state.ladyOfTheLake!.uses).toEqual([{ afterQuest: 1, holder: 6, target: 4, alignment: "evil" }])
        expect(state.leader).toBe(3)

        // Quest 3: the holder declines Excalibur before the cards are played; two fail cards fail it.
        state = voteAll(propose(state, [3, 5, 6], 5), true)
        state = applyAction(state, { type: "useExcalibur", player: 5, target: null })
        state = playCards(state, [5, 6])
        expect(state.quests[2].status).toBe("failed")
        expect(state.stage).toBe("ladyOfTheLake")

        // Lady of the Lake: Morgana examines Merlin.
        state = applyAction(state, { type: "useLadyOfTheLake", player: 4, target: 0 })
        expect(state.leader).toBe(4)

        // Quest 4 needs two fails; one is not enough.
        state = runQuest(state, [0, 1, 2, 4], [4], 0)
        state = applyAction(state, { type: "useExcalibur", player: 0, target: null })
        expect(state.quests[3]).toMatchObject({ status: "succeeded", result: { failCount: 1 } })
        expect(getScore(state)).toEqual({ succeeded: 3, failed: 1 })

        // Good won three quests: the assassin finds Merlin.
        expect(state.stage).toBe("assassination")
        state = applyAction(state, { type: "assassinate", player: 5, target: 0 })
        expect(state.result).toEqual({ winner: "evil", reason: "merlinAssassinated" })
    })
})

describe("full Big Box games (2.2 characters)", () => {
    // 8 players, leader 0: 0 merlin, 1 percival, 2 cleric, 3 untrustworthyServant, 4 loyalServant
    // · 5 morgana, 6 assassin, 7 lunatic
    const eight = () => setup(withCharacters(createRule(8), { add: ["cleric", "untrustworthyServant", "lunatic"] }))

    const toRecruitment = () => {
        let state = eight()
        expect(getPlayerView(state, 2).startInfo).toEqual([{ id: "clericSeesFirstLeader", seat: 0, alignment: "good" }])

        // Quest 1: the lunatic must fail it.
        state = voteAll(propose(state, [0, 1, 7]), true)
        expect(getPlayerView(state, 7).playableCards).toEqual(["fail"])
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 7, card: "success" }), "CARD_NOT_PLAYABLE")
        state = playCards(state, [7])
        expect(state.quests[0].result).toEqual({ success: false, failCount: 1, cards: ["success", "success", "fail"] })

        // Quests 2-4 succeed; the untrustworthy servant cannot fail.
        state = voteAll(propose(state, [0, 1, 2, 3]), true)
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 3, card: "fail" }), "GOOD_MUST_SUCCEED")
        state = playCards(state)
        state = runQuest(state, [0, 2, 3, 4])
        state = runQuest(state, [0, 1, 2, 3, 4])
        expect(getScore(state)).toEqual({ succeeded: 3, failed: 1 })
        expect(state.stage).toBe("recruitment")
        return state
    }

    it("the assassin recruits the untrustworthy servant, who finds Merlin", () => {
        let state = applyAction(toRecruitment(), { type: "recruit", player: 6, target: 3 })
        expect(getPendingActions(state)).toEqual([{ type: "assassinate", players: [3] }])
        state = applyAction(state, { type: "assassinate", player: 3, target: 0 })
        expect(state.result).toEqual({ winner: "evil", reason: "merlinAssassinated" })
        expect(getPlayerView(state).players![3]).toEqual({ character: "untrustworthyServant", alignment: "evil" })
    })

    it("the recruited untrustworthy servant misses Merlin", () => {
        let state = applyAction(toRecruitment(), { type: "recruit", player: 6, target: 3 })
        state = applyAction(state, { type: "assassinate", player: 3, target: 1 })
        expect(state.result).toEqual({ winner: "good", reason: "assassinationMissed" })
    })

    it("the assassin guesses wrong and assassinates as usual", () => {
        let state = applyAction(toRecruitment(), { type: "recruit", player: 6, target: 2 })
        expect(getPendingActions(state)).toEqual([{ type: "assassinate", players: [6] }])
        state = applyAction(state, { type: "assassinate", player: 6, target: 0 })
        expect(state.result).toEqual({ winner: "evil", reason: "merlinAssassinated" })
    })

    it("the brute and the revealer help fail three quests", () => {
        // 10 players, leader 0: 0 merlin, 1 percival, 2-5 loyalServant · 6 brute, 7 morgana, 8 assassin, 9 revealer
        let state = setup(withCharacters(createRule(10), { add: ["brute", "revealer"], remove: ["mordred", "oberon"] }))
        state = runQuest(state, [0, 6, 9], [6])
        state = runQuest(state, [0, 1, 2, 9], [9])
        expect(getPlayerView(state, 3).revealer).toEqual({ seat: 9, afterQuest: 1 })
        state = runQuest(state, [0, 1, 2, 3])

        // Quest 4: the brute may no longer fail.
        state = voteAll(propose(state, [0, 1, 2, 3, 6]), true)
        expect(getPlayerView(state, 6).playableCards).toEqual(["success"])
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 6, card: "fail" }), "CARD_NOT_PLAYABLE")
        state = playCards(state)
        expect(state.quests[3].status).toBe("succeeded")

        state = runQuest(state, [0, 1, 2, 3, 7], [7])
        expect(state.result).toEqual({ winner: "evil", reason: "threeQuestsFailed" })
    })
})

describe("a full Big Box game with loyalty cards (2.3 characters)", () => {
    it("the trickster and the troublemaker lie to the Lady of the Lake", () => {
        // 8 players, leader 1, Lady with loyalty cards starts with Merlin (seat 0):
        // 0 merlin, 1 percival, 2 troublemaker, 3-4 loyalServant · 5 morgana, 6 assassin, 7 trickster
        const rule = withCharacters(createRule(8, { ladyOfTheLake: "loyalty" }), { add: ["trickster", "troublemaker"] })
        expectAvalonError(() => withCharacters(createRule(8, { ladyOfTheLake: true }), { add: ["trickster", "troublemaker"] }), "INVALID_RULE")
        let state = setup(rule, 1)
        expect(state.ladyOfTheLake!.holder).toBe(0)
        expect(getPlayerView(state, 0).knownPlayers.map(known => known.seat)).toEqual([5, 6, 7])

        // Quest 1 succeeds; quest 2 fails: the trickster plays a fail, the troublemaker cannot.
        state = runQuest(state, [1, 3, 4])
        state = voteAll(propose(state, [2, 3, 4, 7]), true)
        expectAvalonError(() => applyAction(state, { type: "playQuestCard", player: 2, card: "fail" }), "GOOD_MUST_SUCCEED")
        state = playCards(state, [7])
        expect(getScore(state)).toEqual({ succeeded: 1, failed: 1 })

        // Merlin examines the trickster, who shows the good card.
        state = applyAction(state, { type: "useLadyOfTheLake", player: 0, target: 7 })
        expect(state.stage).toBe("loyalty")
        expect(getPlayerView(state, 7).showableLoyalty).toEqual(["good", "evil"])
        state = applyAction(state, { type: "showLoyalty", player: 7, shown: "good" })
        expect(getPlayerView(state, 0).loyaltyChecks).toEqual([{ source: "ladyOfTheLake", viewer: 0, target: 7, shown: "good" }])
        expect(getPlayerView(state, 1).loyaltyChecks).toEqual([{ source: "ladyOfTheLake", viewer: 0, target: 7 }])
        expect(state.ladyOfTheLake!.holder).toBe(7)
        expect(state.leader).toBe(3)

        // Quest 3 succeeds; the trickster examines the troublemaker, who must show the evil card.
        state = runQuest(state, [3, 4, 0, 1])
        expectAvalonError(() => applyAction(state, { type: "useLadyOfTheLake", player: 7, target: 0 }), "INVALID_LADY_OF_THE_LAKE_TARGET")
        state = applyAction(state, { type: "useLadyOfTheLake", player: 7, target: 2 })
        expect(getPlayerView(state, 2).showableLoyalty).toEqual(["evil"])
        expectAvalonError(() => applyAction(state, { type: "showLoyalty", player: 2, shown: "good" }), "LOYALTY_CARD_NOT_SHOWABLE")
        state = applyAction(state, { type: "showLoyalty", player: 2, shown: "evil" })

        // Quest 4 needs two fails and gets them; the troublemaker examines Morgana, who cannot lie.
        state = runQuest(state, [4, 0, 1, 5, 6], [5, 6])
        expect(getScore(state)).toEqual({ succeeded: 2, failed: 2 })
        state = applyAction(state, { type: "useLadyOfTheLake", player: 2, target: 5 })
        expectAvalonError(() => applyAction(state, { type: "showLoyalty", player: 5, shown: "good" }), "LOYALTY_CARD_NOT_SHOWABLE")
        state = applyAction(state, { type: "showLoyalty", player: 5, shown: "evil" })
        expect(state.ladyOfTheLake!.uses.map(use => [use.holder, use.target])).toEqual([[0, 7], [7, 2], [2, 5]])

        // Quest 5 succeeds; the assassin takes the troublemaker for Merlin.
        state = runQuest(state, [5, 0, 1, 2, 3])
        expect(state.stage).toBe("assassination")
        state = applyAction(state, { type: "assassinate", player: 6, target: 2 })
        expect(state.result).toEqual({ winner: "good", reason: "assassinationMissed" })
        expect(getPlayerView(state, 4).loyaltyChecks).toEqual([
            { source: "ladyOfTheLake", viewer: 0, target: 7, shown: "good" },
            { source: "ladyOfTheLake", viewer: 7, target: 2, shown: "evil" },
            { source: "ladyOfTheLake", viewer: 2, target: 5, shown: "evil" },
        ])
    })
})

describe("full Big Box games with sorcerers and rogues (2.4 modules)", () => {
    // 10 players, leader 0, Excalibur:
    // 0 merlin, 1 percival, 2 sorcererGood, 3 rogueGood, 4-5 loyalServant · 6 sorcererEvil, 7 morgana, 8 assassin, 9 rogueEvil
    const ten = () => setup(withCharacters(createRule(10, { excalibur: true }), {
        add: ["sorcererGood", "rogueGood", "sorcererEvil", "rogueEvil"],
        remove: ["loyalServant", "loyalServant", "mordred", "oberon"],
        sorcererEvilHidden: true,
    }))

    it("the good rogue wins alone", () => {
        let state = ten()
        expect(state.characters).toEqual(["merlin", "percival", "sorcererGood", "rogueGood", "loyalServant", "loyalServant", "sorcererEvil", "morgana", "assassin", "rogueEvil"])
        // The hidden evil sorcerer knows his team, who do not know him; Merlin sees him, not the evil rogue.
        expect(getPlayerView(state, 7).knownPlayers.map(known => known.seat)).toEqual([8])
        expect(getPlayerView(state, 6).knownPlayers.map(known => known.seat)).toEqual([7, 8])
        expect(getPlayerView(state, 0).knownPlayers.map(known => known.seat)).toEqual([6, 7, 8])

        // Quest 1: the leader keeps the watch token; the good rogue plays his card.
        state = voteAll(propose(state, [0, 3, 6], 3), true)
        expect(getPendingActions(state)).toEqual([{ type: "giveWatchToken", players: [0] }])
        state = giveWatch(state, 0)
        expect(getPlayerView(state, 3).playableCards).toEqual(["success", "rogueSuccess"])
        state = playKinds(state, { 3: "rogueSuccess" })
        state = applyAction(state, { type: "useExcalibur", player: 3, target: null })
        expect(state.quests[0].result).toMatchObject({ success: true, cards: ["success", "success", "rogueSuccess"] })

        // Quest 2: the evil sorcerer's magic card fails a clean quest.
        state = voteAll(propose(state, [1, 2, 4, 6], 2), true)
        state = giveWatch(state, 6)
        expect(getPlayerView(state, 6).playableCards).toEqual(["success", "magic"])
        state = playKinds(state, { 6: "magic" })
        state = applyAction(state, { type: "useExcalibur", player: 2, target: null })
        expect(state.quests[1]).toMatchObject({ status: "failed", result: { failCount: 0, cards: ["success", "success", "success", "magic"] } })

        // Quest 3: the good sorcerer's magic card reverses Morgana's fail.
        state = voteAll(propose(state, [2, 4, 5, 7], 4), true)
        state = giveWatch(state, 4)
        state = playKinds(state, { 2: "magic", 7: "fail" })
        state = applyAction(state, { type: "useExcalibur", player: 4, target: null })
        expect(state.quests[2]).toMatchObject({ status: "succeeded", result: { failCount: 1 } })
        expect(getScore(state)).toEqual({ succeeded: 2, failed: 1 })

        // Quest 4: Excalibur cancels the evil sorcerer's magic card; the good rogue's second card wins it for him alone.
        state = voteAll(propose(state, [0, 1, 3, 4, 6], 1), true)
        state = giveWatch(state, 4)
        state = playKinds(state, { 3: "rogueSuccess", 6: "magic" })
        state = applyAction(state, { type: "useExcalibur", player: 1, target: 6 })
        expect(state.quests[3]).toMatchObject({ status: "succeeded", result: { cards: ["success", "success", "success", "success", "rogueSuccess"] } })
        expect(getRogueTokens(state)).toEqual({ rogueSuccess: 2, rogueFail: 0 })
        expect(state.result).toEqual({ winner: "good", reason: "rogueSoloWin", soloWinner: 3 })
        expect(getWinners(state)).toEqual([3])
        expect(getPendingActions(state)).toEqual([])
    })

    it("the evil rogue wins alone", () => {
        let state = ten()
        const quest = (members: number[], holder: number, watch: number, cards = {}) => {
            state = giveWatch(voteAll(propose(state, members, holder), true), watch)
            state = playKinds(state, cards)
            state = applyAction(state, { type: "useExcalibur", player: holder, target: null })
        }
        quest([0, 1, 9], 1, 0, { 9: "rogueFail" })
        quest([1, 2, 4, 5], 2, 1)
        quest([2, 4, 5, 9], 4, 9, { 9: "fail" })
        // Watched, the evil rogue had to play a plain fail: one rogue token only.
        expect(getRogueTokens(state)).toEqual({ rogueSuccess: 0, rogueFail: 1 })
        expect(getScore(state)).toEqual({ succeeded: 1, failed: 2 })
        quest([3, 4, 5, 7, 9], 4, 3, { 7: "fail", 9: "rogueFail" })
        expect(state.result).toEqual({ winner: "evil", reason: "rogueSoloWin", soloWinner: 9 })
        expect(getWinners(state)).toEqual([9])
    })

    it("good wins after the fifth quest, a partial victory for the good rogue", () => {
        let state = ten()
        const quest = (members: number[], holder: number, cards = {}) => {
            state = giveWatch(voteAll(propose(state, members, holder), true), members[0])
            state = playKinds(state, cards)
            state = applyAction(state, { type: "useExcalibur", player: holder, target: null })
        }
        quest([0, 1, 4], 1)
        quest([1, 2, 4, 7], 2, { 7: "fail" })
        quest([2, 4, 5, 9], 4, { 9: "rogueFail" })
        quest([0, 1, 4, 5, 2], 1)
        expect(getScore(state)).toEqual({ succeeded: 2, failed: 2 })
        quest([0, 1, 3, 4, 5], 1, { 3: "rogueSuccess" })
        expect(state.stage).toBe("assassination")
        state = applyAction(state, { type: "assassinate", player: 8, target: 2 })
        expect(state.result).toEqual({ winner: "good", reason: "assassinationMissed", partialWinner: 3 })
        expect(getWinners(state)).toEqual([0, 1, 2, 3, 4, 5])
    })
})

describe("full Big Box games with messengers and the ambush (2.5 modules)", () => {
    // 10 players, leader 0, the ambush (teams of 4, 5, 5, 6, 6), the senior messenger knowing the junior one:
    // 0 merlin, 1 percival, 2 messengerSenior, 3 messengerJunior, 4 sorcererGood, 5 loyalServant
    // · 6 sorcererEvil, 7 morgana, 8 assassin, 9 messengerEvil
    const ten = () => setup(withCharacters(createRule(10, { ambush: true }), {
        add: ["messengerSenior", "messengerJunior", "messengerEvil", "sorcererGood", "sorcererEvil"],
        remove: ["loyalServant", "loyalServant", "oberon", "loyalServant", "mordred"],
        messengerSeniorSeesJunior: true,
    }))
    /** Plays a quest whose leader sets aside the card of `aside`. */
    const quest = (state: GameState, members: number[], aside: number, cards: Record<number, QuestCardKind> = {}) => {
        const played = playKinds(voteAll(propose(state, members), true), cards)
        expect(getPendingActions(played)).toEqual([{ type: "ambush", players: [state.leader] }])
        return applyAction(played, { type: "ambush", player: state.leader, target: aside })
    }

    it("good wins the fifth quest with the messengers' aid, but the assassin finds both messengers", () => {
        let state = ten()
        expect(getPlayerView(state, 2).knownPlayers).toEqual([{ seat: 3, via: "messengerSeniorSeesJunior", character: "messengerJunior" }])
        expect(getPlayerView(state, 0).knownPlayers.map(known => known.seat)).toEqual([6, 7, 8, 9])

        // Quest 1: both good messengers write; the leader sets aside a plain success.
        state = quest(state, [0, 2, 3, 5], 5, { 2: "goodMessage", 3: "goodMessage" })
        expect(state.quests[0].result).toEqual({ success: true, failCount: 0, cards: ["success", "goodMessage", "goodMessage"], ambush: { target: 5, card: "success" } })
        expect(getPlayerView(state, 0).quests[0].result!.ambush).toEqual({ target: 5, card: "success" })

        // Quest 2: the leader catches the evil message, but Morgana's fail is enough.
        state = quest(state, [1, 2, 6, 7, 9], 9, { 7: "fail", 9: "evilMessage" })
        expect(state.quests[1]).toMatchObject({ status: "failed", result: { cards: ["success", "success", "success", "fail"], ambush: { target: 9, card: "evilMessage" } } })

        // Quest 3: the senior messenger's second message.
        state = quest(state, [0, 1, 2, 3, 4], 0, { 2: "goodMessage" })
        expect(getMessageTokens(state)).toEqual({ goodMessage: 3, evilMessage: 0 })
        expect(getPlayerView(state, 2).goodMessagesLeft).toBe(0)

        // Quest 4: two fails are needed and two are played.
        state = voteAll(propose(state, [2, 5, 6, 7, 8, 9]), true)
        expect(getPlayerView(state, 2).playableCards).toEqual(["success"])
        state = playKinds(state, { 7: "fail", 8: "fail" })
        state = applyAction(state, { type: "ambush", player: 3, target: 2 })
        expect(getScore(state)).toEqual({ succeeded: 2, failed: 2 })

        // Quest 5: one fail, which the good messages take away.
        state = quest(state, [0, 1, 3, 4, 5, 7], 0, { 7: "fail" })
        expect(state.quests[4].result).toEqual({
            success: true, failCount: 0, cards: ["success", "success", "success", "success", "fail"], ambush: { target: 0, card: "success" }, messengerAid: "good",
        })
        expect(state.stage).toBe("assassination")

        state = applyAction(state, { type: "assassinate", player: 8, targets: [3, 2] })
        expect(state.result).toEqual({ winner: "evil", reason: "messengersAssassinated" })
        expect(getWinners(state)).toEqual([6, 7, 8, 9])
        expect(getPlayerView(state, 5).messengerAssassination).toEqual({ assassin: 8, targets: [3, 2] })
    })

    it("the assassin names the messengers and misses", () => {
        let state = ten()
        state = quest(state, [0, 1, 2, 3], 0)
        state = quest(state, [0, 1, 2, 3, 4], 1, { 3: "goodMessage" })
        state = quest(state, [0, 1, 2, 3, 4], 2)
        expect(state.stage).toBe("assassination")
        state = applyAction(state, { type: "assassinate", player: 8, targets: [2, 5] })
        expect(state.result).toEqual({ winner: "good", reason: "messengersMissed" })
        expect(getWinners(state)).toEqual([0, 1, 2, 3, 4, 5])
    })

    it("the evil messages add a fail to a clean fifth quest", () => {
        let state = ten()
        state = quest(state, [0, 1, 5, 9], 5, { 9: "evilMessage" })
        state = quest(state, [0, 1, 2, 3, 4], 1)
        state = quest(state, [0, 1, 5, 7, 9], 7, { 9: "evilMessage" })
        state = quest(state, [0, 1, 2, 3, 4, 5], 3)
        expect(getScore(state)).toEqual({ succeeded: 2, failed: 2 })
        expect(getMessageTokens(state)).toEqual({ goodMessage: 0, evilMessage: 2 })
        state = quest(state, [0, 1, 2, 3, 4, 5], 4)
        expect(state.quests[4]).toMatchObject({ status: "failed", result: { failCount: 1, messengerAid: "evil" } })
        expect(state.result).toEqual({ winner: "evil", reason: "threeQuestsFailed" })
        expect(getWinners(state)).toEqual([6, 7, 8, 9])
    })
})

describe("full Big Box games with plot cards (2.6 module)", () => {
    const pick = <T>(items: readonly T[], random: () => number) => items[Math.floor(random() * items.length)]

    /** Plays a whole game, every choice made at random among the legal ones, checking the plot cards at each step. */
    const playOut = (rule: Rule, seed: number) => {
        const random = seededRandom(seed)
        let state = createGame(rule, { random })
        const total = getPlotDeck(rule.numberOfPlayers).length
        const used = new Set<PlotCardKind>()
        for (let step = 0; state.stage !== "ended"; step++) {
            expect(step).toBeLessThan(2000)
            const plot = state.plot!
            const inWindow = getPlotWindow(state) && PLOT_CARDS[getPlotWindow(state)!.card].timing === "immediate" ? 1 : 0
            const held = plot.hands.reduce((sum, hand) => sum + hand.length, 0)
            expect(plot.deck.length + plot.drawn.length + held + plot.discards.length + inWindow).toBe(total)
            const view = getPlayerView(state, step % rule.numberOfPlayers)
            expect(view.plot!.deckCount).toBe(plot.deck.length)
            expect(view.plot).not.toHaveProperty("deck")

            const [pending] = getPendingActions(state)
            const player = pending.players[0]
            const team = getCurrentTeam(state)
            switch (pending.type) {
                case "givePlotCard":
                    state = applyAction(state, { type: "givePlotCard", player, card: pick(plot.drawn, random), target: pick(state.characters.map((_, seat) => seat).filter(seat => seat !== player), random) })
                    break
                case "usePlot": {
                    expect(getPendingActions(state).every(action => action.players.length === 1 && action.players[0] === player)).toBe(true)
                    const window = getPlotWindow(state)!
                    if (!window.required && random() < 0.4) {
                        state = applyAction(state, { type: "passPlot", player })
                        break
                    }
                    const targets = getPlotTargets(state, player, window.card)
                    const target = targets.length ? pick(targets, random) : undefined
                    const targetCard = window.card === "restoreYourHonor" ? pick(plot.hands[target!], random) : undefined
                    used.add(window.card)
                    state = applyAction(state, { type: "usePlot", player, card: window.card, ...(target !== undefined ? { target } : {}), ...(targetCard ? { targetCard } : {}) })
                    break
                }
                case "proposeTeam": {
                    const members = Array.from({ length: state.quests[getCurrentQuestIndex(state)].teamSize }, (_, i) => (player + i) % rule.numberOfPlayers)
                    state = applyAction(state, { type: "proposeTeam", player, members, ...(rule.excalibur ? { excaliburHolder: members[1] } : {}) })
                    break
                }
                case "voteTeam":
                    state = pending.players.reduce((next, voter) => applyAction(next, { type: "voteTeam", player: voter, approve: random() < 0.7 }), state)
                    break
                case "giveWatchToken":
                    state = applyAction(state, { type: "giveWatchToken", player, target: pick(team!.members, random) })
                    break
                case "playQuestCard": {
                    state = applyAction(state, { type: "playQuestCard", player, card: pick(getPlayableCards(state, player), random) })
                    const faceUp = state.plot!.events.find(event => event.type === "use" && event.card === "weFoundYou" && event.quest === getCurrentQuestIndex(state) && event.target === player)
                    if (faceUp?.type === "use" && state.quests[getCurrentQuestIndex(state)]?.pendingCards) {
                        expect(faceUp.revealed).toBe(state.quests[getCurrentQuestIndex(state)].pendingCards!.find(card => card.player === player)!.card)
                    }
                    break
                }
                case "useExcalibur": {
                    const holder = team!.excaliburHolder!
                    const faceUp = state.plot!.events.flatMap(event => event.type === "use" && event.card === "weFoundYou" && event.quest === getCurrentQuestIndex(state) ? [event.target] : [])
                    const targets = team!.members.filter(member => member !== holder && !faceUp.includes(member))
                    state = applyAction(state, { type: "useExcalibur", player: holder, target: random() < 0.5 || !targets.length ? null : pick(targets, random) })
                    break
                }
                case "ambush":
                    state = applyAction(state, { type: "ambush", player, target: pick(team!.members, random) })
                    break
                case "useLadyOfTheLake": {
                    const lady = state.ladyOfTheLake!
                    const former = [lady.holder, ...lady.uses.map(use => use.holder)]
                    state = applyAction(state, { type: "useLadyOfTheLake", player, target: pick(state.characters.map((_, seat) => seat).filter(seat => !former.includes(seat)), random) })
                    break
                }
                case "showLoyalty":
                    state = applyAction(state, { type: "showLoyalty", player, shown: pick(getShowableLoyalty(state, player), random) })
                    break
                case "recruit":
                case "assassinate":
                    state = applyAction(state, { type: pending.type, player, target: pick(state.characters.map((_, seat) => seat).filter(seat => seat !== player), random) })
                    break
                default:
                    throw new Error(`unexpected ${pending.type}`)
            }
        }
        // What an ambush saw stays with its user until the end, then everyone sees it.
        state.plot!.events.forEach((event, index) => {
            if (event.type === "use" && event.card === "ambush") {
                expect(getPlayerView(state, (event.player + 1) % rule.numberOfPlayers).plot!.events[index]).toEqual(event)
            }
        })
        return { state, used }
    }

    it("plays to the end with every player count, never running out of plot cards", () => {
        const used = new Set<PlotCardKind>()
        const reasons = new Set<string>()
        for (let n = 5; n <= 12; n++) {
            for (let seed = 0; seed < 12; seed++) {
                const options = { plotCards: true, excalibur: seed % 2 === 0, ladyOfTheLake: seed % 3 === 0 ? "loyalty" as const : false, ambush: n >= 8 && seed % 4 === 1, ...(n >= 11 && seed % 2 === 1 ? { lancelot: "rule2" as const } : {}) }
                const { state, used: inGame } = playOut(createRule(n, options), n * 100 + seed)
                inGame.forEach(card => used.add(card))
                reasons.add(state.result!.reason)
                expect(state.plot!.events.filter(event => event.type === "draw").every(event => event.type === "draw" && event.cards.length === getPlotDrawCount(n))).toBe(true)
            }
        }
        expect([...used].sort()).toEqual(Object.keys(PLOT_CARDS).filter(card => card !== "charge").sort())
        expect(reasons.has("teamProposalLimitReached")).toBe(true)
    })

    it("plays with every Big Box module at once", () => {
        const rule = withCharacters(createRule(10, { plotCards: true, excalibur: true, ladyOfTheLake: "loyalty", ambush: true }), {
            add: ["messengerSenior", "messengerJunior", "rogueGood", "messengerEvil", "rogueEvil", "trickster"],
            remove: ["loyalServant", "loyalServant", "loyalServant", "mordred", "oberon", "morgana"],
        })
        for (let seed = 0; seed < 20; seed++) {
            expect(playOut(rule, seed).state.stage).toBe("ended")
        }
    })
})
