import { CHARACTERS, CharacterKey } from './character';
import { AvalonError } from './error';
import { DraftState, oppositeAlignment, previousSeat, startTeamBuilding } from './internal';
import { defaultRandom, randomInt, shuffle } from './random';
import { Rule, validateRule } from './rule';
import { CreateGameOptions, GameState, STATE_VERSION, StartInfo } from './types';

const RULE1_DECK = [true, true, false, false, false]
const RULE2_DECK = [true, true, false, false, false, false, false]

const isPermutationOf = (candidate: readonly unknown[], characters: readonly CharacterKey[]) => {
    if (!Array.isArray(candidate) || candidate.length !== characters.length) {
        return false
    }
    const sortedCandidate = candidate.map(String).sort()
    const sortedCharacters = [...characters].sort()
    return sortedCandidate.every((key, i) => key === sortedCharacters[i])
}

/**
 * Starts a new game: validates the rule, deals the characters, picks the first leader, shuffles the Lancelot deck,
 * records start-of-game information (the cleric's) and opens the first quest. With `rule.ambush` every quest's
 * `teamSize` is one more than in `rule.quests`. The rule is copied into the state,
 * so later changes to it have no effect.
 *
 * @throws {AvalonError} `INVALID_RULE`, `INVALID_CHARACTERS` or `INVALID_FIRST_LEADER`.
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
    }
    startTeamBuilding(draft, 0, true)
    return draft
}
