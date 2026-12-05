import { createAdaptiveV2LearnerState, updateProblemSupport } from './adaptiveFadingEngine'
import { extractEvidence, isInsufficientEvidence } from './evidenceExtractor'
import { calculateSupportExposure } from './supportExposure'
import type {
  CognitiveStage,
  StageDecision,
  StageEvaluation,
  StageEvaluations,
  StageSupportLevels,
  SupportLevel,
} from './types'
import type { SupportExposureObservation, SupportExposureStats } from './supportExposure'

export type SimulatedBehavior =
  | 'success'
  | 'helped_success'
  | 'local_error'
  | 'self_correction'
  | 'unknown_error'

export interface SimulatedChildProfile {
  id: string
  label: string
  problems: Array<Record<CognitiveStage, SimulatedBehavior>>
}

export interface SimulatedProblemResult {
  problemOrder: number
  problemId: string
  baselineSupportLevels: StageSupportLevels
  effectiveSupportLevels: StageSupportLevels
  nextSupportLevels: StageSupportLevels
  evidenceTypes: Record<CognitiveStage, ReturnType<typeof extractEvidence>['evidenceType']>
  decisions: Record<CognitiveStage, StageDecision>
  helpRequests: Record<CognitiveStage, number>
}

export interface SimulatedChildReport {
  id: string
  label: string
  problems: SimulatedProblemResult[]
  supportTrajectory: Record<CognitiveStage, SupportLevel[]>
  nextSupportTrajectory: Record<CognitiveStage, SupportLevel[]>
  fadeCount: Record<CognitiveStage, number>
  restoreCount: Record<CognitiveStage, number>
  validEvidenceRatio: Record<CognitiveStage, number>
  helpRequestCount: Record<CognitiveStage, number>
  exposure: SupportExposureStats
}

const stages: CognitiveStage[] = ['understand', 'structure', 'calculate']

const levelsFromState = (state: ReturnType<typeof createAdaptiveV2LearnerState>): StageSupportLevels => ({
  understand: state.stages.understand.baselineSupportLevel,
  structure: state.stages.structure.baselineSupportLevel,
  calculate: state.stages.calculate.baselineSupportLevel,
})

function evaluationFor(
  stage: CognitiveStage,
  behavior: SimulatedBehavior,
  baselineSupportLevel: SupportLevel,
): StageEvaluation {
  const canRequestHelp = baselineSupportLevel < 3
  const askedForHelp = behavior === 'helped_success' && canRequestHelp
  const effective = askedForHelp
    ? Math.min(3, baselineSupportLevel + 1) as SupportLevel
    : baselineSupportLevel
  const finalCorrect = behavior === 'success' || behavior === 'helped_success' || behavior === 'self_correction'
  const unknown = behavior === 'unknown_error'
  return {
    stage,
    firstAttemptCorrect: behavior === 'self_correction' ? false : finalCorrect,
    finalAnswerCorrect: finalCorrect,
    errorType: finalCorrect ? null : unknown ? 'unknown' : stage === 'calculate'
      ? 'arithmetic_error'
      : stage === 'structure' ? 'incorrect_mathematical_structure' : 'incorrect_quantity_relation',
    errorOrigin: finalCorrect ? 'none' : unknown ? 'unknown' : 'local',
    baselineSupportLevel,
    maxEffectiveSupportLevel: effective,
    helpRequestCount: askedForHelp ? 1 : 0,
    selfCorrected: behavior === 'self_correction',
    responseBeforeHint: true,
    childCompletedCriticalOperation: true,
    directAnswerProvided: baselineSupportLevel === 3,
    assessmentConfidence: 'high',
    evaluationStatus: 'valid',
    assessmentIssue: unknown ? 'upstream_attribution_unknown' : null,
    validExposure: true,
  }
}

function stageRecord<T>(factory: (stage: CognitiveStage) => T): Record<CognitiveStage, T> {
  return Object.fromEntries(stages.map((stage) => [stage, factory(stage)])) as Record<CognitiveStage, T>
}

export function simulateAdaptiveV2Child(profile: SimulatedChildProfile): SimulatedChildReport {
  let state = createAdaptiveV2LearnerState()
  const exposureObservations: SupportExposureObservation[] = []
  const problems: SimulatedProblemResult[] = []

  profile.problems.forEach((behaviors, index) => {
    const problemId = `SIM-${profile.id}-${index + 1}`
    const baselineSupportLevels = levelsFromState(state)
    const evaluations = stageRecord((stage) =>
      evaluationFor(stage, behaviors[stage], baselineSupportLevels[stage])) as StageEvaluations
    const evidenceTypes = stageRecord((stage) => extractEvidence(evaluations[stage]).evidenceType)
    const effectiveSupportLevels = stageRecord((stage) => evaluations[stage].maxEffectiveSupportLevel)
    const helpRequests = stageRecord((stage) => evaluations[stage].helpRequestCount)
    const result = updateProblemSupport(state, problemId, evaluations)
    state = result.state
    const nextSupportLevels = levelsFromState(state)

    stages.forEach((stage) => exposureObservations.push({
      stage,
      baselineSupportLevel: baselineSupportLevels[stage],
      effectiveSupportLevel: effectiveSupportLevels[stage],
      helpRequestCount: helpRequests[stage],
    }))
    problems.push({
      problemOrder: index + 1,
      problemId,
      baselineSupportLevels,
      effectiveSupportLevels,
      nextSupportLevels,
      evidenceTypes,
      decisions: result.decisions,
      helpRequests,
    })
  })

  const supportTrajectory = stageRecord((stage) =>
    problems.map((problem) => problem.baselineSupportLevels[stage]))
  const nextSupportTrajectory = stageRecord((stage) =>
    problems.map((problem) => problem.nextSupportLevels[stage]))
  const fadeCount = stageRecord((stage) =>
    problems.filter((problem) => problem.decisions[stage].decision === 'fade').length)
  const restoreCount = stageRecord((stage) =>
    problems.filter((problem) => problem.decisions[stage].decision === 'restore').length)
  const helpRequestCount = stageRecord((stage) =>
    problems.reduce((sum, problem) => sum + problem.helpRequests[stage], 0))
  const validEvidenceRatio = stageRecord((stage) => {
    if (!problems.length) return 0
    const valid = problems.filter(
      (problem) => !isInsufficientEvidence(problem.evidenceTypes[stage]),
    ).length
    return valid / problems.length
  })

  return {
    id: profile.id,
    label: profile.label,
    problems,
    supportTrajectory,
    nextSupportTrajectory,
    fadeCount,
    restoreCount,
    validEvidenceRatio,
    helpRequestCount,
    exposure: calculateSupportExposure(exposureObservations),
  }
}

const repeat = (
  understand: SimulatedBehavior,
  structure: SimulatedBehavior,
  calculate: SimulatedBehavior,
  count = 8,
) => Array.from({ length: count }, () => ({ understand, structure, calculate }))

export const PREPILOT_SIMULATION_PROFILES: SimulatedChildProfile[] = [
  { id: 'high', label: '高能力稳定成功', problems: repeat('success', 'success', 'success') },
  { id: 'low', label: '低能力连续错误', problems: repeat('local_error', 'local_error', 'local_error') },
  {
    id: 'uneven', label: '阶段能力不均衡',
    problems: repeat('success', 'helped_success', 'unknown_error'),
  },
  { id: 'help', label: '频繁主动求助', problems: repeat('helped_success', 'helped_success', 'helped_success') },
  {
    id: 'errors', label: '渐退后连续错误',
    problems: [
      ...repeat('success', 'success', 'success', 4),
      ...repeat('local_error', 'local_error', 'local_error', 4),
    ],
  },
  { id: 'correct', label: '无额外提示的自我纠正', problems: repeat('self_correction', 'self_correction', 'self_correction') },
  {
    id: 'calc_unknown', label: 'Calculate 持续 unknown',
    problems: repeat('success', 'success', 'unknown_error'),
  },
]

export function runPrepilotTrajectorySimulations(): SimulatedChildReport[] {
  return PREPILOT_SIMULATION_PROFILES.map(simulateAdaptiveV2Child)
}
