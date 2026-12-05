import { ADAPTIVE_V2_CONFIG, createInitialStageStates } from './config'
import { extractEvidence, isInsufficientEvidence } from './evidenceExtractor'
import type {
  AdaptiveV2LearnerState,
  CognitiveStage,
  ProblemDecisionResult,
  StageDecision,
  StageEvaluation,
  StageEvaluations,
  StageLearningState,
  SupportLevel,
} from './types'
import type { AdaptiveV2Configuration } from './config'

export const COGNITIVE_STAGES: CognitiveStage[] = ['understand', 'structure', 'calculate']

export function createAdaptiveV2LearnerState(): AdaptiveV2LearnerState {
  return { stages: createInitialStageStates(), processedProblemIds: [] }
}

function updateCounters(
  state: StageLearningState,
  evidenceType: ReturnType<typeof extractEvidence>['evidenceType'],
): Pick<StageLearningState, 'consecutiveSuccesses' | 'consecutiveDifficulties'> {
  if (evidenceType === 'reliable_success') {
    return { consecutiveSuccesses: state.consecutiveSuccesses + 1, consecutiveDifficulties: 0 }
  }
  if (evidenceType === 'reliable_difficulty') {
    return { consecutiveSuccesses: 0, consecutiveDifficulties: state.consecutiveDifficulties + 1 }
  }
  return { consecutiveSuccesses: 0, consecutiveDifficulties: 0 }
}

function clampLevel(level: number, config: AdaptiveV2Configuration): SupportLevel {
  return Math.min(config.maxSupportLevel, Math.max(config.minSupportLevel, level)) as SupportLevel
}

export function updateStageSupport(
  problemId: string,
  previous: StageLearningState,
  evaluation: StageEvaluation,
  config: AdaptiveV2Configuration = ADAPTIVE_V2_CONFIG,
): { state: StageLearningState; decision: StageDecision } {
  const evidence = extractEvidence(evaluation)
  const counters = updateCounters(previous, evidence.evidenceType)
  const exposureCount = previous.validExposureCountAtLevel + (evidence.countsAsValidExposure ? 1 : 0)
  const current = previous.baselineSupportLevel
  const explorationBefore = previous.l3ExplorationStatus ??
    (current < config.maxSupportLevel ? 'succeeded' : 'unexplored')
  const insufficient = isInsufficientEvidence(evidence.evidenceType)
  const previousUnevaluable = previous.consecutiveUnevaluable ?? 0
  const consecutiveUnevaluable = insufficient ? previousUnevaluable + 1 : 0
  const counterInterruption = insufficient &&
    (previous.consecutiveSuccesses > 0 || previous.consecutiveDifficulties > 0)
    ? {
        reason: evidence.evidenceType,
        previousConsecutiveSuccesses: previous.consecutiveSuccesses,
        previousConsecutiveDifficulties: previous.consecutiveDifficulties,
      }
    : null
  const dataQualityWarning = consecutiveUnevaluable >=
    config.dataQuality.consecutiveUnevaluableWarningThreshold
    ? 'consecutive_unevaluable_opportunities'
    : null

  let next = current
  let decision: StageDecision['decision'] = 'maintain'
  let reason = insufficient
    ? 'insufficient_transition_evidence'
    : 'threshold_not_reached'
  let explorationAfter = explorationBefore

  if (
    current < config.maxSupportLevel &&
    counters.consecutiveDifficulties >= config.restore.consecutiveDifficultiesRequired
  ) {
    next = clampLevel(current + config.maxChangePerProblem, config)
    decision = 'restore'
    reason = 'repeated_difficulty'
    if (next === config.maxSupportLevel && explorationBefore === 'succeeded') {
      explorationAfter = 'failed'
      reason = 'exploration_failed_repeated_difficulty'
    }
  } else if (
    current === config.maxSupportLevel &&
    explorationBefore === 'unexplored' &&
    config.exploratoryFading.enabled &&
    exposureCount >= config.exploratoryFading.minValidExposures
  ) {
    next = clampLevel(current - config.maxChangePerProblem, config)
    decision = 'fade'
    reason = 'exploratory_fading'
    explorationAfter = 'succeeded'
  } else if (
    current > config.minSupportLevel &&
    current < config.maxSupportLevel &&
    counters.consecutiveSuccesses >= config.fade.consecutiveSuccessesRequired
  ) {
    next = clampLevel(current - config.maxChangePerProblem, config)
    decision = 'fade'
    reason = 'stable_success'
  }

  const levelChanged = next !== current
  const updated: StageLearningState = {
    baselineSupportLevel: next,
    consecutiveSuccesses: levelChanged ? 0 : counters.consecutiveSuccesses,
    consecutiveDifficulties: levelChanged ? 0 : counters.consecutiveDifficulties,
    validExposureCountAtLevel: levelChanged ? 0 : exposureCount,
    l3ExplorationStatus: explorationAfter,
    consecutiveUnevaluable,
    dataQualityWarning,
    lastDecision: decision,
    lastDecisionReason: reason,
    evidenceHistory: [
      ...previous.evidenceHistory,
      { problemId, supportLevel: current, evidenceType: evidence.evidenceType },
    ],
  }

  return {
    state: updated,
    decision: {
      decisionId: `${problemId}:${evaluation.stage}:decision:${config.algorithmVersion}`,
      problemId,
      stage: evaluation.stage,
      previousSupportLevel: current,
      nextSupportLevel: next,
      evidenceType: evidence.evidenceType,
      consecutiveSuccesses: counters.consecutiveSuccesses,
      consecutiveDifficulties: counters.consecutiveDifficulties,
      l3ExplorationStatus: explorationAfter,
      consecutiveUnevaluable,
      counterInterruption,
      dataQualityWarning,
      decision,
      reason,
      algorithmVersion: config.algorithmVersion,
      configurationVersion: config.configurationVersion,
    },
  }
}

function duplicateDecision(
  problemId: string,
  stage: CognitiveStage,
  evaluation: StageEvaluation,
  state: StageLearningState,
  config: AdaptiveV2Configuration,
): StageDecision {
  return {
    decisionId: `${problemId}:${stage}:decision:${config.algorithmVersion}`,
    problemId,
    stage,
    previousSupportLevel: state.baselineSupportLevel,
    nextSupportLevel: state.baselineSupportLevel,
    evidenceType: extractEvidence(evaluation).evidenceType,
    consecutiveSuccesses: state.consecutiveSuccesses,
    consecutiveDifficulties: state.consecutiveDifficulties,
    l3ExplorationStatus: state.l3ExplorationStatus ?? 'unexplored',
    consecutiveUnevaluable: state.consecutiveUnevaluable ?? 0,
    counterInterruption: null,
    dataQualityWarning: state.dataQualityWarning ?? null,
    decision: 'maintain',
    reason: 'duplicate_completion_ignored',
    algorithmVersion: config.algorithmVersion,
    configurationVersion: config.configurationVersion,
  }
}

export function updateProblemSupport(
  learner: AdaptiveV2LearnerState,
  problemId: string,
  evaluations: StageEvaluations,
  config: AdaptiveV2Configuration = ADAPTIVE_V2_CONFIG,
): ProblemDecisionResult {
  if (learner.processedProblemIds.includes(problemId)) {
    return {
      state: learner,
      duplicateCompletionIgnored: true,
      decisions: {
        understand: duplicateDecision(problemId, 'understand', evaluations.understand, learner.stages.understand, config),
        structure: duplicateDecision(problemId, 'structure', evaluations.structure, learner.stages.structure, config),
        calculate: duplicateDecision(problemId, 'calculate', evaluations.calculate, learner.stages.calculate, config),
      },
    }
  }

  const results = Object.fromEntries(COGNITIVE_STAGES.map((stage) => [
    stage,
    updateStageSupport(problemId, learner.stages[stage], evaluations[stage], config),
  ])) as Record<CognitiveStage, ReturnType<typeof updateStageSupport>>

  return {
    state: {
      stages: {
        understand: results.understand.state,
        structure: results.structure.state,
        calculate: results.calculate.state,
      },
      processedProblemIds: [...learner.processedProblemIds, problemId],
    },
    decisions: {
      understand: results.understand.decision,
      structure: results.structure.decision,
      calculate: results.calculate.decision,
    },
    duplicateCompletionIgnored: false,
  }
}
