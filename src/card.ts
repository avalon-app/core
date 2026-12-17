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
 * number of magic cards reverses that. `extraFails` (-1 or 1) is the messengers' aid, which takes a fail away or adds
 * one before the magic cards are counted.
 */
export const tallyQuestCards = (cards: readonly QuestCardKind[], failsRequired: number, extraFails = 0) => {
    const failCount = cards.filter(card => QUEST_CARDS[card].counts === "fail").length + extraFails
    const magicCount = cards.filter(card => card === "magic").length
    const success = (failCount < failsRequired) !== (magicCount % 2 === 1)
    return { success, failCount }
}

/**
 * The card Excalibur turns a card into: the target swaps it for a standard card that counts the other way. A card
 * that counts as a success (rogue success and good message included) becomes a `fail`, one that counts as a fail
 * becomes a `success`, and a `magic` card becomes a `success`, which cancels its reversal.
 */
export const switchQuestCard = (card: QuestCardKind): QuestCardKind => {
    return QUEST_CARDS[card].counts === "success" ? "fail" : "success"
}
