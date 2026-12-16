/**
 * The kinds of quest card. Which ones a seat may play depends on its character and the quest
 * (see `getPlayableCards`).
 *
 * - `success`, `fail`: the standard cards.
 * - `rogueSuccess`, `rogueFail`: the rogues' cards (rogue module).
 * - `magic`: the sorcerers' card (sorcerer module).
 * - `goodMessage`, `evilMessage`: the messengers' letters (messenger module).
 */
export type QuestCardKind = "success" | "fail" | "rogueSuccess" | "rogueFail" | "magic" | "goodMessage" | "evilMessage"

/**
 * How every kind of quest card is counted when the quest resolves: as a `success`, as a `fail`, or — for `magic` —
 * as neither (an odd number of magic cards reverses the result instead). The key order is the order cards are
 * listed in `QuestResult.cards`.
 */
export const QUEST_CARDS = {
    success: { counts: "success" },
    fail: { counts: "fail" },
    rogueSuccess: { counts: "success" },
    rogueFail: { counts: "fail" },
    magic: { counts: null },
    goodMessage: { counts: "success" },
    evilMessage: { counts: "fail" },
} as const satisfies Record<QuestCardKind, { readonly counts: "success" | "fail" | null }>

const KIND_ORDER = Object.keys(QUEST_CARDS) as QuestCardKind[]

/**
 * Checks whether a value is a known quest card kind.
 */
export const isQuestCardKind = (value: unknown): value is QuestCardKind => {
    return typeof value === "string" && Object.prototype.hasOwnProperty.call(QUEST_CARDS, value)
}

/**
 * Sorts cards into the fixed `QUEST_CARDS` order, so a stored result never tells who played what.
 */
export const sortQuestCards = (cards: readonly QuestCardKind[]): QuestCardKind[] => {
    return [...cards].sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b))
}

/**
 * Counts the revealed cards of a quest: it fails when at least `failsRequired` cards count as fails, and an odd
 * number of magic cards reverses that.
 */
export const tallyQuestCards = (cards: readonly QuestCardKind[], failsRequired: number) => {
    const failCount = cards.filter(card => QUEST_CARDS[card].counts === "fail").length
    const magicCount = cards.filter(card => card === "magic").length
    const success = (failCount < failsRequired) !== (magicCount % 2 === 1)
    return { success, failCount }
}

/**
 * The card Excalibur turns a card into.
 */
export const switchQuestCard = (card: QuestCardKind): QuestCardKind => {
    switch (card) {
        case "success": return "fail"
        case "fail": return "success"
        // The other kinds come with the rogue, sorcerer and messenger modules, which define how Excalibur treats them.
        default: return card
    }
}
