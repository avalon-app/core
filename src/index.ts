// Configuration
export { CHARACTERS, isCharacterKey } from "./character"
export type { Alignment, CharacterKey } from "./character"
export { createRule, getLadyOfTheLakeMode, getSupportedPlayerCounts, validateRule, withCharacters } from "./rule"
export type {
    CharacterChanges, LadyOfTheLakeMode, LancelotVariant, QuestConfig, Rule, RuleOptions, TeamProposalLimit, VisibilityRule
} from "./rule"
export { isQuestCardKind, QUEST_CARDS } from "./card"
export type { QuestCardKind } from "./card"
export { getPlotDeck, getPlotDrawCount, isPlotCardKind, PLOT_CARDS } from "./plot"
export type { PlotCardKind, PlotCardTiming } from "./plot"

// Game lifecycle
export { createGame } from "./game"
export { applyAction } from "./actions"
export { STATE_VERSION } from "./types"
export { upgradeState } from "./upgrade"
export type {
    CreateGameOptions, GameAction, GameActionType, GameResult, GameState, LadyOfTheLakeState, LadyOfTheLakeUse,
    LancelotDeck, LoyaltyCheck, LoyaltyCheckSource, PendingAction, PendingLoyaltyCheck, PlotEvent, PlotState, PlotUse,
    PlotWindow, Quest, QuestCard, QuestResult, QuestStatus, Recruitment, Stage, StartInfo, Team, WinReason
} from "./types"

// Queries
export {
    areLancelotsSwitched, getAlignment, getAssassinSeat, getCurrentQuest, getCurrentQuestIndex, getCurrentTeam,
    getLegacyQuestCards, getMessageTokens, getPendingActions, getPlayableCards, getPlotTargets, getPlotWindow,
    getRogueTokens, getScore, getSeatsOf, getShowableLoyalty, getUsablePlotCards, getWinners
} from "./selectors"
export { getPlayerView } from "./view"
export type {
    KnownPlayer, LadyOfTheLakeUseView, LoyaltyCheckView, PlayerView, PlotEventView, PlotView, QuestView, TeamView
} from "./view"

// Errors
export { AvalonError, isAvalonError } from "./error"
export type { AvalonErrorCode } from "./error"
