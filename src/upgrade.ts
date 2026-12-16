import { QuestCardKind } from './card';
import { assertState } from './internal';
import { GameState, STATE_VERSION } from './types';

/** The parts of a version 2 quest whose shape changed in version 3. */
type QuestV2 = {
    readonly pendingCards?: readonly { readonly player: number; readonly success: boolean }[]
    readonly result?: {
        readonly cards: readonly boolean[]
        readonly excalibur?: { readonly target: number; readonly originalCard: boolean }
    }
}

const toKind = (success: boolean): QuestCardKind => success ? "success" : "fail"

/**
 * Brings a persisted state up to `STATE_VERSION`. A current state is returned as it is; a version 2 state (from 2.0
 * or 2.1) gets its quest cards recorded by kind. The given state is never modified.
 *
 * `applyAction` and `getPlayerView` do this on their own, so stored games keep working without a migration. Call it
 * when you read `GameState` fields yourself.
 *
 * @throws {AvalonError} `INVALID_STATE` for anything else.
 */
export const upgradeState = (state: GameState | { readonly version: 2 }): GameState => {
    assertState(state)
    if (state.version === STATE_VERSION) {
        return state as GameState
    }
    const legacy = state as unknown as { readonly quests: readonly QuestV2[] }
    return {
        ...legacy,
        version: STATE_VERSION,
        quests: legacy.quests.map(quest => ({
            ...quest,
            ...(quest.pendingCards ? { pendingCards: quest.pendingCards.map(card => ({ player: card.player, card: toKind(card.success) })) } : {}),
            ...(quest.result ? {
                result: {
                    ...quest.result,
                    cards: quest.result.cards.map(toKind),
                    ...(quest.result.excalibur ? {
                        excalibur: { target: quest.result.excalibur.target, originalCard: toKind(quest.result.excalibur.originalCard) },
                    } : {}),
                },
            } : {}),
        })),
    } as unknown as GameState
}
