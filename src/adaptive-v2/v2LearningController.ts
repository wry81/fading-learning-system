import { ADAPTIVE_V2_CONFIG } from './config'
import { updateProblemSupport } from './adaptiveFadingEngine'
import { evaluateProblemEventLogs } from './eventLogAdapter'
import { FixedFadingPolicy } from './policies/FixedFadingPolicy'
import { FIXED_FADING_ALGORITHM_VERSION } from '../experimentVersions'
import type {
  AdaptiveV2Condition,
  AdaptiveV2LearnerState,
  CognitiveStage,
  FixedFadingConfiguration,
  StageDecision,
  StageEventLog,
  StageSupportLevels,
  UpstreamAttributionEvidence,
  V2ProblemRecord,
} from './types'

export interface CompleteV2ProblemInput {
  participantId: string
  condition: AdaptiveV2Condition
  sessionId: number
  problemId: string
  problemOrder: number
  baselineSupportLevels: StageSupportLevels
  logs: Record<CognitiveStage, StageEventLog>
  learnerState: AdaptiveV2LearnerState
  answers: number[]
  correctAnswers: number[]
  attributions?: UpstreamAttributionEvidence[]
  fixedConfiguration?: FixedFadingConfiguration
  completedAt?: number
}

export interface CompleteV2ProblemResult {
  learnerState: AdaptiveV2LearnerState
  record: V2ProblemRecord
}

const stages: CognitiveStage[] = ['understand', 'structure', 'calculate']

function fixedDecision(
  stage: CognitiveStage,
  input: CompleteV2ProblemInput,
  nextSupportLevels: StageSupportLevels,
  configurationVersion: string,
): StageDecision {
  return {
    decisionId: `${input.problemId}:${stage}:decision:${FIXED_FADING_ALGORITHM_VERSION}`,
    problemId: input.problemId,
    stage,
    previousSupportLevel: input.baselineSupportLevels[stage],
    nextSupportLevel: nextSupportLevels[stage],
    evidenceType: 'insufficient_evidence',
    consecutiveSuccesses: input.learnerState.stages[stage].consecutiveSuccesses,
    consecutiveDifficulties: input.learnerState.stages[stage].consecutiveDifficulties,
    l3ExplorationStatus: input.learnerState.stages[stage].l3ExplorationStatus ?? 'unexplored',
    consecutiveUnevaluable: input.learnerState.stages[stage].consecutiveUnevaluable ?? 0,
    counterInterruption: null,
    dataQualityWarning: input.learnerState.stages[stage].dataQualityWarning ?? null,
    decision: 'fixed_schedule',
    reason: 'configured_sequence',
    algorithmVersion: FIXED_FADING_ALGORITHM_VERSION,
    configurationVersion,
  }
}

export function completeV2Problem(input: CompleteV2ProblemInput): CompleteV2ProblemResult {
  const evaluations = evaluateProblemEventLogs(input.logs, input.attributions)
  let learnerState = input.learnerState
  let nextSupportLevels: StageSupportLevels
  let decisions: Record<CognitiveStage, StageDecision>
  let algorithmVersion = ADAPTIVE_V2_CONFIG.algorithmVersion
  let configurationVersion = ADAPTIVE_V2_CONFIG.configurationVersion

  if (input.condition === 'adaptive_v2') {
    const result = updateProblemSupport(
      input.learnerState,
      input.problemId,
      evaluations,
      ADAPTIVE_V2_CONFIG,
    )
    learnerState = result.state
    decisions = result.decisions
    nextSupportLevels = {
      understand: learnerState.stages.understand.baselineSupportLevel,
      structure: learnerState.stages.structure.baselineSupportLevel,
      calculate: learnerState.stages.calculate.baselineSupportLevel,
    }
  } else {
    if (!input.fixedConfiguration) throw new Error('Fixed Fading requires a configuration.')
    const policy = new FixedFadingPolicy(input.fixedConfiguration)
    policy.assertReadyForFormalUse()
    const nextOrder = input.problemOrder + 1
    const lastEntry = input.fixedConfiguration.sequence.at(-1)
    nextSupportLevels = nextOrder <= (lastEntry?.problemOrder ?? 0)
      ? policy.getBaselineSupportLevels(nextOrder)
      : { ...input.baselineSupportLevels }
    algorithmVersion = FIXED_FADING_ALGORITHM_VERSION
    configurationVersion = policy.configurationVersion
    decisions = Object.fromEntries(stages.map((stage) => [
      stage,
      fixedDecision(stage, input, nextSupportLevels, configurationVersion),
    ])) as Record<CognitiveStage, StageDecision>
  }

  const completedAt = input.completedAt ?? Date.now()
  const correct = input.answers.length === input.correctAnswers.length &&
    input.answers.every((answer, index) => answer === input.correctAnswers[index])
  return {
    learnerState,
    record: {
      recordId: `${input.sessionId}:${input.problemId}`,
      participantId: input.participantId,
      condition: input.condition,
      sessionId: input.sessionId,
      problemId: input.problemId,
      problemOrder: input.problemOrder,
      baselineSupportLevels: { ...input.baselineSupportLevels },
      nextSupportLevels,
      userAnswers: [...input.answers],
      correctAnswers: [...input.correctAnswers],
      isCorrect: correct,
      events: input.logs,
      evaluations,
      decisions,
      upstreamAttributions: [...(input.attributions ?? [])],
      algorithmVersion,
      configurationVersion,
      completedAt,
      reflectionText: '',
      reflectionSkipped: false,
      perceivedOwnership: null,
      perceivedDifficulty: null,
      reflectionSubmittedAt: null,
    },
  }
}
