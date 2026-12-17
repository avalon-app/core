/**
 * The side a character plays for.
 */
export type Alignment = "good" | "evil"

/**
 * Every character supported by the engine, keyed by its stable identifier, with its starting alignment.
 * Lancelots may switch alignment during the game (see `Rule.lancelot`), and a recruited untrustworthy servant turns
 * evil; use `getAlignment` for the current one.
 *
 * What a character can do is not stored here: the engine applies it (see `getPlayableCards`, `getShowableLoyalty`,
 * `getPlayerView`).
 */
export const CHARACTERS = {
    merlin: { alignment: "good" },
    percival: { alignment: "good" },
    loyalServant: { alignment: "good" },
    lancelotGood: { alignment: "good" },
    morgana: { alignment: "evil" },
    assassin: { alignment: "evil" },
    oberon: { alignment: "evil" },
    mordred: { alignment: "evil" },
    minion: { alignment: "evil" },
    lancelotEvil: { alignment: "evil" },
    // Big Box characters
    /** Learns the first leader's alignment at the start of the game. */
    cleric: { alignment: "good" },
    /** Appears evil to Merlin and knows the assassin. Good may lose him to evil in the recruitment stage. */
    untrustworthyServant: { alignment: "good" },
    /** Must play a fail card on every quest. */
    lunatic: { alignment: "evil" },
    /** May only play fail cards on the first three quests. */
    brute: { alignment: "evil" },
    /** Is revealed to everyone once two quests have failed. */
    revealer: { alignment: "evil" },
    /** May show either loyalty card when their loyalty is checked. */
    trickster: { alignment: "evil" },
    /** Must show the opposite loyalty card when their loyalty is checked. */
    troublemaker: { alignment: "good" },
    /** May play magic cards, which reverse the result of a quest when there is an odd number of them. */
    sorcererGood: { alignment: "good" },
    /** May play magic cards, but never a fail card. */
    sorcererEvil: { alignment: "evil" },
    /** May play rogue success cards, and wins alone after the third successful quest if he played two of them. */
    rogueGood: { alignment: "good" },
    /**
     * May play rogue fail cards, and wins alone after the third failed quest if he played two of them. Merlin and the
     * other evil players do not know him, nor he them.
     */
    rogueEvil: { alignment: "evil" },
    /**
     * A good messenger: may play good message cards, two of which may count over the game. Good messages on enough
     * quests take a fail away from the fifth one; the assassin may name both good messengers instead of Merlin.
     */
    messengerSenior: { alignment: "good" },
    /** The other good messenger, whom the senior messenger may know (optional rule). */
    messengerJunior: { alignment: "good" },
    /** May play evil message cards, which on enough quests add a fail to the fifth one. */
    messengerEvil: { alignment: "evil" },
} as const satisfies Record<string, { readonly alignment: Alignment }>

/**
 * The identifier of a character.
 */
export type CharacterKey = keyof typeof CHARACTERS

/**
 * Characters that may appear at most once in a game. The others (loyal servants, minions) may repeat.
 */
export const UNIQUE_CHARACTERS: readonly CharacterKey[] = [
    "merlin", "percival", "lancelotGood", "morgana", "assassin", "oberon", "mordred", "lancelotEvil",
    "cleric", "untrustworthyServant", "lunatic", "brute", "revealer", "trickster", "troublemaker",
    "sorcererGood", "sorcererEvil", "rogueGood", "rogueEvil", "messengerSenior", "messengerJunior", "messengerEvil",
]

/**
 * Checks whether a value is a known character key.
 */
export const isCharacterKey = (value: unknown): value is CharacterKey => {
    return typeof value === "string" && Object.prototype.hasOwnProperty.call(CHARACTERS, value)
}

/**
 * Checks whether a character is one of the two Lancelots.
 */
export const isLancelot = (character: CharacterKey) => {
    return character === "lancelotGood" || character === "lancelotEvil"
}
