// Configuration
export { CHARACTERS, isCharacterKey } from "./character"
export type { Alignment, CharacterKey } from "./character"
export { createRule, getSupportedPlayerCounts, validateRule, withCharacters } from "./rule"
export type { CharacterChanges, LancelotVariant, QuestConfig, Rule, RuleOptions, TeamProposalLimit, VisibilityRule } from "./rule"
export { isQuestCardKind, QUEST_CARDS } from "./card"
export type { QuestCardKind } from "./card"

// Game lifecycle
export { createGame } from "./game"
export { applyAction } from "./actions"
export { STATE_VERSION } from "./types"
export { upgradeState } from "./upgrade"
export type {
    CreateGameOptions, GameAction, GameActionType, GameResult, GameState, LadyOfTheLakeState, LadyOfTheLakeUse,
    LancelotDeck, PendingAction, Quest, QuestCard, QuestResult, QuestStatus, Recruitment, Stage, StartInfo, Team, WinReason
} from "./types"

// Queries
export {
    areLancelotsSwitched, getAlignment, getAssassinSeat, getCurrentQuest, getCurrentQuestIndex, getCurrentTeam,
    getLegacyQuestCards, getPendingActions, getPlayableCards, getScore, getSeatsOf
} from "./selectors"
export { getPlayerView } from "./view"
export type { KnownPlayer, LadyOfTheLakeUseView, PlayerView, QuestView, TeamView } from "./view"

// Errors
export { AvalonError, isAvalonError } from "./error"
export type { AvalonErrorCode } from "./error"
