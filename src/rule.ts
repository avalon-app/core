import { Alignment, CHARACTERS, CharacterKey, isCharacterKey, UNIQUE_CHARACTERS } from './character';
import { AvalonError } from './error';
import { PLOT_CARDS_MIN_PLAYERS } from './plot';

/**
 * How the Lancelots behave.
 *
 * - `rule1`: a shuffled pile of 5 cards (2 switch / 3 no-switch). From the third quest on, one card is revealed
 *   every time a team-building phase starts — re-proposals after a rejected vote included. Each revealed switch
 *   card swaps the two Lancelots' alignments. Once all 5 cards are revealed there are no more switches.
 * - `rule2`: a shuffled pile of 7 cards (2 switch / 5 no-switch) truncated to 5. One card is revealed at the start
 *   of every quest, starting with the first.
 * - `rule3`: the Lancelots never switch, but see each other at the start of the game.
 */
export type LancelotVariant = "rule1" | "rule2" | "rule3"

export const LANCELOT_VARIANTS: readonly LancelotVariant[] = ["rule1", "rule2", "rule3"]

/**
 * How the Lady of the Lake examines a player.
 *
 * - `classic`: the holder learns the target's current alignment.
 * - `loyalty`: the target shows the holder a loyalty card (`showLoyalty`), which may be a lie (see
 *   `getShowableLoyalty`). Required when the trickster or troublemaker is in play.
 */
export type LadyOfTheLakeMode = "classic" | "loyalty"

export const LADY_OF_THE_LAKE_MODES: readonly LadyOfTheLakeMode[] = ["classic", "loyalty"]

/** Characters who may show a loyalty card other than their alignment, which the classic Lady of the Lake would bypass. */
const LOYALTY_LIARS: readonly CharacterKey[] = ["trickster", "troublemaker"]

/** The messenger module plays with all three messengers (recommended from seven players, not enforced). */
const MESSENGERS: readonly CharacterKey[] = ["messengerSenior", "messengerJunior", "messengerEvil"]

/** The ambush (the rulebook's trapper module) is for eight players or more. */
const AMBUSH_MIN_PLAYERS = 8

/**
 * The configuration of one quest.
 */
export type QuestConfig = {
    /** Number of players on the team. */
    readonly teamSize: number
    /** Number of fail cards needed for the quest to fail (2 for the 4th quest with 7+ players). */
    readonly failsRequired: number
}

/**
 * How many team proposals may be made before evil wins.
 *
 * - `scope: "quest"`: per quest — the classic rule is 5 (the 5th rejected proposal in a quest makes evil win).
 * - `scope: "game"`: across the whole game.
 *
 * `count` says what adds up: every proposal (`"proposals"`, the default) or only the rejected ones (`"rejections"`,
 * teams turned down by The King Returns included). It only matters with `scope: "game"`: within a quest every proposal
 * but the last one was rejected anyway. `{ scope: "game", max: 5, count: "rejections" }` makes evil win with the 5th
 * rejection of the game, however many teams were approved.
 */
export type TeamProposalLimit = {
    readonly scope: "quest" | "game"
    readonly max: number
    readonly count?: "proposals" | "rejections"
}

/**
 * Describes what some characters learn about others at the start of the game.
 * A viewer never sees themselves through a visibility rule.
 */
export type VisibilityRule = {
    /** Stable identifier, e.g. for localising the hint shown to the viewer. */
    readonly id: string
    /** Characters who receive this information. */
    readonly viewers: readonly CharacterKey[]
    /** Characters the viewers see (without learning which character they are). */
    readonly visible: readonly CharacterKey[]
    /** Characters among `visible` whose exact character the viewers also learn. */
    readonly revealCharacter?: readonly CharacterKey[]
}

/**
 * The complete, self-contained configuration of a game. A game keeps its own copy in `GameState.rule`.
 */
export type Rule = {
    readonly numberOfPlayers: number
    /** The characters in play — public information. `createGame` deals them to the seats. */
    readonly characters: readonly CharacterKey[]
    /** The evil character who performs the assassination. */
    readonly assassin: CharacterKey
    /** Exactly 5 quests. */
    readonly quests: readonly QuestConfig[]
    readonly teamProposalLimit: TeamProposalLimit
    /** Off with `false`; `true` is the same as `"classic"` (see `getLadyOfTheLakeMode`). */
    readonly ladyOfTheLake: boolean | LadyOfTheLakeMode
    readonly excalibur: boolean
    /**
     * The ambush (the Big Box trapper module; eight players or more): every team takes one more member than
     * `quests[].teamSize` says, and once the cards are in and Excalibur has been used the leader sets one card aside,
     * looking at it. That card does not count. `Quest.teamSize` in the game state includes the extra member.
     */
    readonly ambush?: boolean
    /**
     * Plot cards (five players or more): at the start of each quest the leader draws plot cards and gives them to
     * other players (see `PlotCardKind`). Public cards; the engine adds the `plotDeal` and `plotWindow` stages.
     */
    readonly plotCards?: boolean
    readonly lancelot?: LancelotVariant
    /**
     * When true, the assassin may assassinate at any point before the game ends, not only after good wins
     * three quests. Hitting Merlin makes evil win; missing makes good win.
     */
    readonly allowEarlyAssassination: boolean
    readonly visibility: readonly VisibilityRule[]
}

/**
 * Optional modules for `createRule`.
 */
export type RuleOptions = {
    readonly lancelot?: LancelotVariant
    /** `true` keeps `ladyOfTheLake: true` in the rule, which plays as `"classic"`. */
    readonly ladyOfTheLake?: boolean | LadyOfTheLakeMode
    readonly excalibur?: boolean
    /** Eight players or more. */
    readonly ambush?: boolean
    readonly plotCards?: boolean
    readonly allowEarlyAssassination?: boolean
}

type Preset = {
    readonly numberOfPlayers: number
    readonly lancelot: boolean
    readonly characters: readonly CharacterKey[]
    readonly assassin?: CharacterKey
    readonly quests: readonly (readonly [teamSize: number, failsRequired: number])[]
}

const QUESTS_5 = [[2, 1], [3, 1], [2, 1], [3, 1], [3, 1]] as const
const QUESTS_6 = [[2, 1], [3, 1], [4, 1], [3, 1], [4, 1]] as const
const QUESTS_7 = [[2, 1], [3, 1], [3, 1], [4, 2], [4, 1]] as const
const QUESTS_8_TO_10 = [[3, 1], [4, 1], [4, 1], [5, 2], [5, 1]] as const
const QUESTS_11_TO_12 = [[3, 1], [4, 1], [5, 1], [6, 2], [6, 1]] as const

const PRESETS: readonly Preset[] = [
    { numberOfPlayers: 5, lancelot: false, quests: QUESTS_5, characters: ["merlin", "percival", "loyalServant", "morgana", "assassin"] },
    { numberOfPlayers: 6, lancelot: false, quests: QUESTS_6, characters: ["merlin", "percival", "loyalServant", "loyalServant", "morgana", "assassin"] },
    { numberOfPlayers: 7, lancelot: false, quests: QUESTS_7, characters: ["merlin", "percival", "loyalServant", "loyalServant", "morgana", "assassin", "oberon"] },
    { numberOfPlayers: 7, lancelot: true, quests: QUESTS_7, characters: ["merlin", "percival", "loyalServant", "lancelotGood", "morgana", "assassin", "lancelotEvil"] },
    { numberOfPlayers: 8, lancelot: false, quests: QUESTS_8_TO_10, characters: ["merlin", "percival", "loyalServant", "loyalServant", "loyalServant", "morgana", "assassin", "minion"] },
    { numberOfPlayers: 8, lancelot: true, quests: QUESTS_8_TO_10, characters: ["merlin", "percival", "loyalServant", "loyalServant", "lancelotGood", "morgana", "assassin", "lancelotEvil"] },
    { numberOfPlayers: 9, lancelot: false, quests: QUESTS_8_TO_10, characters: ["merlin", "percival", "loyalServant", "loyalServant", "loyalServant", "loyalServant", "mordred", "morgana", "assassin"] },
    { numberOfPlayers: 9, lancelot: true, quests: QUESTS_8_TO_10, characters: ["merlin", "percival", "loyalServant", "loyalServant", "loyalServant", "lancelotGood", "morgana", "assassin", "lancelotEvil"] },
    { numberOfPlayers: 10, lancelot: false, quests: QUESTS_8_TO_10, characters: ["merlin", "percival", "loyalServant", "loyalServant", "loyalServant", "loyalServant", "mordred", "morgana", "assassin", "oberon"] },
    { numberOfPlayers: 10, lancelot: true, quests: QUESTS_8_TO_10, assassin: "morgana", characters: ["merlin", "percival", "loyalServant", "loyalServant", "loyalServant", "lancelotGood", "mordred", "morgana", "lancelotEvil", "oberon"] },
    { numberOfPlayers: 11, lancelot: false, quests: QUESTS_11_TO_12, characters: ["merlin", "percival", "loyalServant", "loyalServant", "loyalServant", "loyalServant", "loyalServant", "mordred", "morgana", "assassin", "minion"] },
    { numberOfPlayers: 11, lancelot: true, quests: QUESTS_11_TO_12, characters: ["merlin", "percival", "loyalServant", "loyalServant", "loyalServant", "loyalServant", "lancelotGood", "mordred", "morgana", "lancelotEvil", "assassin"] },
    { numberOfPlayers: 12, lancelot: false, quests: QUESTS_11_TO_12, characters: ["merlin", "percival", "loyalServant", "loyalServant", "loyalServant", "loyalServant", "loyalServant", "mordred", "morgana", "oberon", "assassin", "minion"] },
    { numberOfPlayers: 12, lancelot: true, quests: QUESTS_11_TO_12, characters: ["merlin", "percival", "loyalServant", "loyalServant", "loyalServant", "loyalServant", "lancelotGood", "mordred", "morgana", "lancelotEvil", "oberon", "assassin"] },
]

const DEFAULT_VISIBILITY: readonly VisibilityRule[] = [{
    id: "merlinSeesEvil",
    viewers: ["merlin"],
    visible: ["morgana", "minion", "assassin", "oberon", "lancelotEvil"],
}, {
    id: "percivalSeesMerlinAndMorgana",
    viewers: ["percival"],
    visible: ["merlin", "morgana"],
}, {
    id: "evilSeesEvil",
    viewers: ["morgana", "assassin", "mordred", "minion"],
    visible: ["morgana", "assassin", "mordred", "minion", "lancelotEvil"],
    revealCharacter: ["lancelotEvil"],
}]

const LANCELOTS_SEE_EACH_OTHER: VisibilityRule = {
    id: "lancelotsSeeEachOther",
    viewers: ["lancelotGood", "lancelotEvil"],
    visible: ["lancelotGood", "lancelotEvil"],
}

const cloneVisibilityRule = (rule: VisibilityRule): VisibilityRule => ({
    id: rule.id,
    viewers: [...rule.viewers],
    visible: [...rule.visible],
    ...(rule.revealCharacter ? { revealCharacter: [...rule.revealCharacter] } : {}),
})

const isLadyOfTheLakeSetting = (value: unknown): value is Rule["ladyOfTheLake"] | undefined => {
    return value === undefined || typeof value === "boolean" || LADY_OF_THE_LAKE_MODES.includes(value as LadyOfTheLakeMode)
}

/**
 * How the Lady of the Lake plays in a rule (or in `PlayerView.rule`): `"classic"` for `true`, undefined when she is
 * not in play.
 */
export const getLadyOfTheLakeMode = (rule: Pick<Rule, "ladyOfTheLake">): LadyOfTheLakeMode | undefined => {
    const { ladyOfTheLake } = rule
    return typeof ladyOfTheLake === "string" ? ladyOfTheLake : ladyOfTheLake ? "classic" : undefined
}

/**
 * Lists the player counts that have a built-in preset.
 */
export const getSupportedPlayerCounts = (options: { readonly lancelot?: boolean } = {}): number[] => {
    return PRESETS.filter(p => p.lancelot === !!options.lancelot).map(p => p.numberOfPlayers)
}

/**
 * Builds the standard rule for a player count, with optional modules. The result is a fresh object;
 * customise it with spreads, e.g. `{ ...createRule(7), teamProposalLimit: { scope: "game", max: 15 } }`.
 *
 * @throws {AvalonError} `INVALID_RULE` for an unknown Lancelot variant or Lady of the Lake mode, or the ambush with
 * fewer than eight players; `UNSUPPORTED_PLAYER_COUNT` when no preset exists.
 */
export const createRule = (numberOfPlayers: number, options: RuleOptions = {}): Rule => {
    const { lancelot, ladyOfTheLake } = options
    if (lancelot !== undefined && !LANCELOT_VARIANTS.includes(lancelot)) {
        throw new AvalonError("INVALID_RULE", "Invalid rule: unknown Lancelot variant", { reason: "unknownLancelotVariant", lancelot })
    }
    if (!isLadyOfTheLakeSetting(ladyOfTheLake)) {
        throw new AvalonError("INVALID_RULE", "Invalid rule: unknown Lady of the Lake mode", { reason: "unknownLadyOfTheLakeMode", ladyOfTheLake })
    }
    const preset = PRESETS.find(p => p.numberOfPlayers === numberOfPlayers && p.lancelot === (lancelot !== undefined))
    if (!preset) {
        throw new AvalonError("UNSUPPORTED_PLAYER_COUNT", `No preset for ${numberOfPlayers} players${lancelot ? " with Lancelot" : ""}`, { numberOfPlayers, lancelot })
    }
    if (options.ambush && numberOfPlayers < AMBUSH_MIN_PLAYERS) {
        throw new AvalonError("INVALID_RULE", `Invalid rule: the ambush needs at least ${AMBUSH_MIN_PLAYERS} players`, { reason: "ambushPlayerCount", numberOfPlayers })
    }
    const visibility = lancelot === "rule3" ? [...DEFAULT_VISIBILITY, LANCELOTS_SEE_EACH_OTHER] : DEFAULT_VISIBILITY
    return {
        numberOfPlayers,
        characters: [...preset.characters],
        assassin: preset.assassin ?? "assassin",
        quests: preset.quests.map(([teamSize, failsRequired]) => ({ teamSize, failsRequired })),
        teamProposalLimit: { scope: "quest", max: 5 },
        ladyOfTheLake: typeof ladyOfTheLake === "string" ? ladyOfTheLake : !!ladyOfTheLake,
        excalibur: !!options.excalibur,
        ...(options.ambush ? { ambush: true } : {}),
        ...(options.plotCards ? { plotCards: true } : {}),
        ...(lancelot ? { lancelot } : {}),
        allowEarlyAssassination: !!options.allowEarlyAssassination,
        visibility: visibility.map(cloneVisibilityRule),
    }
}

/**
 * Checks that a (possibly hand-built) rule is internally consistent.
 *
 * @throws {AvalonError} `INVALID_RULE` with `details.reason` naming the first problem found.
 */
export const validateRule = (rule: Rule): void => {
    const invalid = (reason: string, message: string, details?: Record<string, unknown>): never => {
        throw new AvalonError("INVALID_RULE", `Invalid rule: ${message}`, { reason, ...details })
    }
    const { numberOfPlayers, characters, quests, teamProposalLimit } = rule

    if (!Number.isInteger(numberOfPlayers) || numberOfPlayers < 2) {
        invalid("numberOfPlayers", "numberOfPlayers must be an integer of at least 2", { numberOfPlayers })
    }
    if (!Array.isArray(characters) || characters.length !== numberOfPlayers) {
        invalid("characterCount", "there must be exactly one character per player", { numberOfPlayers, characters })
    }
    const unknownCharacters = characters.filter(key => !isCharacterKey(key))
    if (unknownCharacters.length) {
        invalid("unknownCharacter", "characters contain unknown keys", { unknownCharacters })
    }
    const duplicated = UNIQUE_CHARACTERS.filter(key => characters.filter(c => c === key).length > 1)
    if (duplicated.length) {
        invalid("duplicateCharacter", "unique characters appear more than once", { duplicated })
    }
    if (!characters.includes(rule.assassin) || !isCharacterKey(rule.assassin) || CHARACTERS[rule.assassin].alignment !== "evil") {
        invalid("assassin", "the assassin must be an evil character in play", { assassin: rule.assassin })
    }
    if (!Array.isArray(quests) || quests.length !== 5) {
        invalid("questCount", "there must be exactly 5 quests", { quests })
    }
    quests.forEach((quest, index) => {
        if (!Number.isInteger(quest.teamSize) || quest.teamSize < 1 || quest.teamSize > numberOfPlayers) {
            invalid("teamSize", "quest teamSize must be an integer in [1, numberOfPlayers]", { index, teamSize: quest.teamSize })
        }
        if (!Number.isInteger(quest.failsRequired) || quest.failsRequired < 1 || quest.failsRequired > quest.teamSize) {
            invalid("failsRequired", "quest failsRequired must be an integer in [1, teamSize]", { index, failsRequired: quest.failsRequired })
        }
        if (rule.ambush && quest.teamSize + 1 > numberOfPlayers) {
            invalid("teamSize", "with the ambush every team takes one more member, which must still fit", { index, teamSize: quest.teamSize })
        }
        if (rule.excalibur && quest.teamSize < 2) {
            invalid("excaliburTeamSize", "Excalibur needs every team to have at least 2 members", { index, teamSize: quest.teamSize })
        }
    })
    if (!teamProposalLimit || !["quest", "game"].includes(teamProposalLimit.scope) || !Number.isInteger(teamProposalLimit.max) || teamProposalLimit.max < 1) {
        invalid("teamProposalLimit", "teamProposalLimit needs scope \"quest\" or \"game\" and a positive integer max", { teamProposalLimit })
    }
    if (teamProposalLimit.count !== undefined && !["proposals", "rejections"].includes(teamProposalLimit.count)) {
        invalid("teamProposalLimit", "teamProposalLimit.count must be \"proposals\" or \"rejections\"", { teamProposalLimit })
    }
    if (rule.lancelot !== undefined) {
        if (!LANCELOT_VARIANTS.includes(rule.lancelot)) {
            invalid("unknownLancelotVariant", "unknown Lancelot variant", { lancelot: rule.lancelot })
        }
        if (!characters.includes("lancelotGood") || !characters.includes("lancelotEvil")) {
            invalid("lancelotCharacters", "Lancelot rules need both lancelotGood and lancelotEvil in play")
        }
    }
    if (!isLadyOfTheLakeSetting(rule.ladyOfTheLake)) {
        invalid("unknownLadyOfTheLakeMode", "unknown Lady of the Lake mode", { ladyOfTheLake: rule.ladyOfTheLake })
    }
    const messengers = MESSENGERS.filter(key => characters.includes(key))
    if (messengers.length && messengers.length !== MESSENGERS.length) {
        invalid("messengerCharacters", "the messenger module needs messengerSenior, messengerJunior and messengerEvil in play", { characters: messengers })
    }
    if (rule.ambush && numberOfPlayers < AMBUSH_MIN_PLAYERS) {
        invalid("ambushPlayerCount", `the ambush needs at least ${AMBUSH_MIN_PLAYERS} players`, { numberOfPlayers })
    }
    if (rule.plotCards && numberOfPlayers < PLOT_CARDS_MIN_PLAYERS) {
        invalid("plotCardsPlayerCount", `plot cards need at least ${PLOT_CARDS_MIN_PLAYERS} players`, { numberOfPlayers })
    }
    const liars = LOYALTY_LIARS.filter(key => characters.includes(key))
    if (liars.length && getLadyOfTheLakeMode(rule) === "classic") {
        invalid("ladyOfTheLakeMode", "with the trickster or troublemaker in play the Lady of the Lake must use loyalty cards", { ladyOfTheLake: rule.ladyOfTheLake, characters: liars })
    }
    const ids = new Set<string>()
    for (const visibilityRule of rule.visibility) {
        if (typeof visibilityRule.id !== "string" || ids.has(visibilityRule.id)) {
            invalid("visibilityId", "visibility rule ids must be unique strings", { id: visibilityRule.id })
        }
        ids.add(visibilityRule.id)
        const keys = [...visibilityRule.viewers, ...visibilityRule.visible, ...(visibilityRule.revealCharacter ?? [])]
        if (!keys.every(isCharacterKey)) {
            invalid("visibilityCharacter", "visibility rules contain unknown characters", { id: visibilityRule.id })
        }
    }
}

/**
 * Changes for `withCharacters`.
 */
export type CharacterChanges = {
    /** Characters to bring into play. */
    readonly add: readonly CharacterKey[]
    /**
     * Characters to take out, as many good and as many evil ones as `add` brings in. When omitted, each evil
     * character added replaces a minion and each good one a loyal servant.
     */
    readonly remove?: readonly CharacterKey[]
    /**
     * The sorcerer module's optional rule: the evil sorcerer does not reveal himself, so the other evil players do
     * not know him (he still knows them, and Merlin still sees him). Applies when `sorcererEvil` is in play.
     */
    readonly sorcererEvilHidden?: boolean
    /**
     * The messenger module's optional rule: the senior messenger knows who the junior messenger is (not the other way
     * round). Adds the visibility rule `messengerSeniorSeesJunior` when both are in play.
     */
    readonly messengerSeniorSeesJunior?: boolean
}

/** The visibility rules (by id) a Big Box character joins when `withCharacters` adds it. */
const JOINED_VISIBILITY: Partial<Record<CharacterKey, { readonly viewerOf: readonly string[]; readonly visibleIn: readonly string[] }>> = {
    lunatic: { viewerOf: ["evilSeesEvil"], visibleIn: ["merlinSeesEvil", "evilSeesEvil"] },
    brute: { viewerOf: ["evilSeesEvil"], visibleIn: ["merlinSeesEvil", "evilSeesEvil"] },
    revealer: { viewerOf: ["evilSeesEvil"], visibleIn: ["merlinSeesEvil", "evilSeesEvil"] },
    trickster: { viewerOf: ["evilSeesEvil"], visibleIn: ["merlinSeesEvil", "evilSeesEvil"] },
    sorcererEvil: { viewerOf: ["evilSeesEvil"], visibleIn: ["merlinSeesEvil", "evilSeesEvil"] },
    messengerEvil: { viewerOf: ["evilSeesEvil"], visibleIn: ["merlinSeesEvil", "evilSeesEvil"] },
    // Merlin sees him as evil; evil players do not know him.
    untrustworthyServant: { viewerOf: [], visibleIn: ["merlinSeesEvil"] },
    // The evil rogue keeps his eyes closed and his thumb down: nobody knows him and he knows nobody.
    rogueEvil: { viewerOf: [], visibleIn: [] },
}

const GENERIC_CHARACTER: Record<Alignment, CharacterKey> = { good: "loyalServant", evil: "minion" }

/**
 * Returns a copy of a rule with characters swapped in, keeping the number of good and evil players. It also
 * updates the visibility rules for the added characters:
 *
 * - the lunatic, brute, revealer, trickster, evil sorcerer and evil messenger join `merlinSeesEvil` and
 *   `evilSeesEvil` like a minion; with `sorcererEvilHidden` the evil sorcerer stays out of what `evilSeesEvil` shows;
 * - the cleric, troublemaker, good sorcerer, good rogue and good messengers, like a loyal servant, join none (what
 *   the cleric learns is in `StartInfo`); with `messengerSeniorSeesJunior`, a rule of that id shows the senior
 *   messenger the junior one, as such;
 * - the evil rogue joins none either: Merlin and the other evil players do not know him, nor he them;
 * - the untrustworthy servant joins `merlinSeesEvil`, and `untrustworthyServantSeesAssassin` shows him
 *   `rule.assassin` (so set `assassin` first if you change it).
 *
 * Only rules with those ids are touched, so custom visibility rules stay as they are.
 *
 * ```typescript
 * withCharacters(createRule(8), { add: ["cleric", "lunatic"] }) // replaces a loyal servant and the minion
 * withCharacters(createRule(7), { add: ["lunatic"], remove: ["oberon"] })
 * // The trickster and troublemaker need the Lady of the Lake (if any) to use loyalty cards.
 * withCharacters(createRule(8, { ladyOfTheLake: "loyalty" }), { add: ["trickster", "troublemaker"] })
 * // Modules: one or both sorcerers (optionally hiding the evil one from his team), one or both rogues.
 * withCharacters(createRule(8), { add: ["sorcererGood", "sorcererEvil"], sorcererEvilHidden: true })
 * withCharacters(createRule(8), { add: ["rogueGood", "rogueEvil"] })
 * // All three messengers; optionally the senior one knows the junior one.
 * withCharacters(createRule(8), { add: ["messengerSenior", "messengerJunior", "messengerEvil"], messengerSeniorSeesJunior: true })
 * ```
 *
 * @throws {AvalonError} `INVALID_RULE`: `details.reason` is `unknownCharacter`, `noReplaceableCharacter` (nothing
 * left to replace: pass `remove`), `removedCharacterNotInPlay`, `alignmentCountChanged`, or any reason from
 * `validateRule`, which the result goes through.
 */
export const withCharacters = (rule: Rule, changes: CharacterChanges): Rule => {
    const invalid = (reason: string, message: string, details?: Record<string, unknown>): never => {
        throw new AvalonError("INVALID_RULE", `Invalid rule: ${message}`, { reason, ...details })
    }
    const { add, remove } = changes
    const unknownCharacters = [...add, ...(remove ?? [])].filter(key => !isCharacterKey(key))
    if (unknownCharacters.length) {
        invalid("unknownCharacter", "characters contain unknown keys", { unknownCharacters })
    }

    const characters = [...rule.characters]
    const removable = remove ? [...remove] : undefined
    for (const character of add) {
        const alignment = CHARACTERS[character].alignment
        let replaced: CharacterKey | undefined
        if (removable) {
            const index = removable.findIndex(key => CHARACTERS[key].alignment === alignment)
            if (index === -1) {
                invalid("alignmentCountChanged", "remove must take out as many good and evil characters as add brings in", { add, remove })
            }
            replaced = removable.splice(index, 1)[0]
        } else {
            replaced = GENERIC_CHARACTER[alignment]
        }
        const seat = characters.indexOf(replaced as CharacterKey)
        if (seat === -1) {
            if (removable) {
                invalid("removedCharacterNotInPlay", "a character to remove is not in play", { character: replaced })
            }
            invalid("noReplaceableCharacter", `no ${replaced} left to replace; name the characters to take out in remove`, { character, replaces: replaced })
        }
        characters[seat] = character
    }
    if (removable && removable.length) {
        invalid("alignmentCountChanged", "remove must take out as many good and evil characters as add brings in", { add, remove })
    }

    const visibility = rule.visibility.map(cloneVisibilityRule) as { id: string; viewers: CharacterKey[]; visible: CharacterKey[]; revealCharacter?: CharacterKey[] }[]
    for (const character of add) {
        const joined = JOINED_VISIBILITY[character]
        visibility.forEach(visibilityRule => {
            if (joined?.viewerOf.includes(visibilityRule.id) && !visibilityRule.viewers.includes(character)) {
                visibilityRule.viewers.push(character)
            }
            if (joined?.visibleIn.includes(visibilityRule.id) && !visibilityRule.visible.includes(character)) {
                visibilityRule.visible.push(character)
            }
        })
        if (character === "untrustworthyServant" && !visibility.some(visibilityRule => visibilityRule.id === "untrustworthyServantSeesAssassin")) {
            visibility.push({ id: "untrustworthyServantSeesAssassin", viewers: ["untrustworthyServant"], visible: [rule.assassin] })
        }
    }
    if (changes.messengerSeniorSeesJunior && characters.includes("messengerSenior") && characters.includes("messengerJunior")
        && !visibility.some(visibilityRule => visibilityRule.id === "messengerSeniorSeesJunior")) {
        visibility.push({ id: "messengerSeniorSeesJunior", viewers: ["messengerSenior"], visible: ["messengerJunior"], revealCharacter: ["messengerJunior"] })
    }
    if (changes.sorcererEvilHidden && characters.includes("sorcererEvil")) {
        const evilSeesEvil = visibility.find(visibilityRule => visibilityRule.id === "evilSeesEvil")
        if (evilSeesEvil) {
            evilSeesEvil.visible = evilSeesEvil.visible.filter(key => key !== "sorcererEvil")
        }
    }

    const result: Rule = { ...JSON.parse(JSON.stringify(rule)), characters, visibility }
    validateRule(result)
    return result
}
