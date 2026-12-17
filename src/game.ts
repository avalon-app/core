import { CHARACTERS } from './character';
import { AvalonError } from './error';
import { DraftState, oppositeAlignment, previousSeat, startTeamBuilding } from './internal';
import { getPlotDeck } from './plot';
import { defaultRandom, randomInt, shuffle } from './random';
import { Rule, validateRule } from './rule';
import { CreateGameOptions, GameState, STATE_VERSION, StartInfo } from './types';

const RULE1_DECK = [true, true, false, false, false]
const RULE2_DECK = [true, true, false, false, false, false, false]

const isPermutationOf = (candidate: readonly unknown[], items: readonly string[]) => {
    if (!Array.isArray(candidate) || candidate.length !== items.length) {
        return false
    }
    const sortedCandidate = candidate.map(String).sort()
    const sortedItems = [...items].sort()
    return sortedCandidate.every((key, i) => key === sortedItems[i])
}

/**
 * Starts a new game: validates the rule, deals the characters, picks the first leader, shuffles the Lancelot and plot
 * decks, records start-of-game information (the cleric's) and opens the first quest. With `rule.ambush` every quest's
 * `teamSize` is one more than in `rule.quests`. With `rule.plotCards` the game starts with the first leader giving
 * out plot cards (`plotDeal`), not in `teamBuilding`. The rule is copied into the state, so later changes to it have
 * no effect.
 *
 * @throws {AvalonError} `INVALID_RULE`, `INVALID_CHARACTERS`, `INVALID_FIRST_LEADER` or `INVALID_PLOT_DECK`.
 */
export const createGame = (rule: Rule, options: CreateGameOptions = {}): GameState => {
    validateRule(rule)
    const numberOfPlayers = rule.numberOfPlayers
    const random = options.random ?? defaultRandom

    const { firstLeader } = options
    if (firstLeader !== undefined && !(Number.isInteger(firstLeader) && firstLeader >= 0 && firstLeader < numberOfPlayers)) {
        throw new AvalonError("INVALID_FIRST_LEADER", "The first leader must be a seat in [0, numberOfPlayers)", { firstLeader, numberOfPlayers })
    }
    if (options.characters !== undefined && !isPermutationOf(options.characters, rule.characters)) {
        throw new AvalonError("INVALID_CHARACTERS", "The dealt characters must be a permutation of rule.characters", {
            characters: options.characters, expected: rule.characters
        })
    }

    const plotDeck = rule.plotCards ? getPlotDeck(numberOfPlayers) : undefined
    if (options.plotDeck !== undefined && !(plotDeck && isPermutationOf(options.plotDeck, plotDeck))) {
        throw new AvalonError("INVALID_PLOT_DECK", "The plot deck must be a permutation of getPlotDeck(numberOfPlayers)", {
            plotDeck: options.plotDeck, expected: plotDeck,
        })
    }

    const characters = options.characters ? [...options.characters] : shuffle(rule.characters, random)
    const leader = firstLeader ?? randomInt(numberOfPlayers, random)
    const lancelotCards = rule.lancelot === "rule1" ? shuffle(RULE1_DECK, random)
        : rule.lancelot === "rule2" ? shuffle(RULE2_DECK, random).slice(0, 5)
            : undefined
    // Learned at night, before any Lancelot card is revealed. The troublemaker must lie to the cleric too, and the
    // trickster, who may, has no move at night to choose with: both show the opposite alignment.
    const leaderCharacter = characters[leader]
    const leaderAlignment = CHARACTERS[leaderCharacter].alignment
    const clericSees = leaderCharacter === "troublemaker" || leaderCharacter === "trickster" ? oppositeAlignment(leaderAlignment) : leaderAlignment
    const startInfo: StartInfo[] = characters.flatMap((character, viewer) => character === "cleric"
        ? [{ id: "clericSeesFirstLeader" as const, viewer, seat: leader, alignment: clericSees }]
        : [])

    const draft: DraftState = {
        version: STATE_VERSION,
        rule: JSON.parse(JSON.stringify(rule)),
        characters,
        stage: "teamBuilding",
        leader,
        // The ambush adds a member to every team; the card the leader sets aside leaves the usual number to count.
        quests: rule.quests.map(({ teamSize, failsRequired }) => ({ teamSize: teamSize + (rule.ambush ? 1 : 0), failsRequired, status: "pending", teams: [] })),
        ...(lancelotCards ? { lancelotDeck: { cards: lancelotCards, revealed: 0 } } : {}),
        // The Lady of the Lake starts with the player to the right of the first leader.
        ...(rule.ladyOfTheLake ? { ladyOfTheLake: { holder: previousSeat(leader, numberOfPlayers), uses: [] } } : {}),
        ...(startInfo.length ? { startInfo } : {}),
        // Shuffled last, so games without plot cards use the random source exactly as before.
        ...(plotDeck ? {
            plot: {
                deck: options.plotDeck ? [...options.plotDeck] : shuffle(plotDeck, random),
                hands: characters.map(() => []),
                drawn: [],
                discards: [],
                events: [],
            },
        } : {}),
    }
    startTeamBuilding(draft, 0, true)
    return draft
}
