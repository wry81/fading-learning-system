import type { CognitiveStage, SupportLevel, V2ProblemRecord } from '../adaptive-v2'
import type { AnswerRecord, FadingStage, StudyCondition } from '../types'

export interface CommonStageProcessRecord {
  participantId: string
  sessionId: number
  condition: StudyCondition
  problemId: string
  problemSequence: number
  stage: CognitiveStage
  baselineSupportLevel: SupportLevel
  maxEffectiveSupportLevel: SupportLevel
  enteredAt: number | null
  firstInteractionAt: number | null
  completedAt: number | null
  stageEngagementTimeMs: number | null
  timeToFirstStageInteractionMs: number | null
  timeToFirstHelpMs: number | null
  firstAttemptCorrect: boolean | null
  finalAnswerCorrect: boolean | null
  selfCorrected: boolean | null
  checkCount: number
  helpRequestCount: number
  directAnswerProvided: boolean
  childCompletedCriticalOperation: boolean | null
  logValid: boolean
  systemError: boolean
}

const stages: CognitiveStage[] = ['understand', 'structure', 'calculate']
const level = (stage: FadingStage): SupportLevel =>
  ({ none: 0, minimal: 1, partial: 2, full_support: 3 })[stage] as SupportLevel

export function commonStageRecordsFromV2(record: V2ProblemRecord): CommonStageProcessRecord[] {
  return stages.map((stage) => {
    const log = record.events[stage]
    const evaluation = record.evaluations[stage]
    const entered = log.events.find((event) => event.type === 'stage_entered') ?? null
    const first = log.events.find((event) => event.type === 'stage_first_interaction') ?? null
    const completed = log.events.find((event) => event.type === 'stage_completed_actual') ?? null
    const firstHelp = log.events.find((event) => event.type === 'help_requested') ?? null
    return {
      participantId: record.participantId,
      sessionId: record.sessionId,
      condition: record.condition,
      problemId: record.problemId,
      problemSequence: record.problemOrder,
      stage,
      baselineSupportLevel: record.baselineSupportLevels[stage],
      maxEffectiveSupportLevel: evaluation.maxEffectiveSupportLevel,
      enteredAt: entered?.timestamp ?? null,
      firstInteractionAt: first?.timestamp ?? null,
      completedAt: completed?.timestamp ?? null,
      stageEngagementTimeMs: entered && completed ? Math.max(0, completed.timestamp - entered.timestamp) : null,
      timeToFirstStageInteractionMs: entered && first ? Math.max(0, first.timestamp - entered.timestamp) : null,
      timeToFirstHelpMs: entered && firstHelp ? Math.max(0, firstHelp.timestamp - entered.timestamp) : null,
      firstAttemptCorrect: evaluation.firstAttemptCorrect,
      finalAnswerCorrect: evaluation.finalAnswerCorrect,
      selfCorrected: evaluation.selfCorrected,
      checkCount: log.events.filter((event) => event.type === 'check_submitted').length,
      helpRequestCount: evaluation.helpRequestCount,
      directAnswerProvided: evaluation.directAnswerProvided,
      childCompletedCriticalOperation: evaluation.childCompletedCriticalOperation,
      logValid: evaluation.evaluationStatus === 'valid',
      systemError: evaluation.evaluationStatus === 'system_error',
    }
  })
}

export function commonStageRecordsFromLegacy(record: AnswerRecord): CommonStageProcessRecord[] {
  const stepMap = [record.steps.step1, record.steps.step2, record.steps.step3]
  return stages.map((stage, index) => {
    const step = stepMap[index]!
    const firstAttemptCorrect = null
    return {
      participantId: record.participantId,
      sessionId: record.sessionId,
      condition: record.condition,
      problemId: record.questionId,
      problemSequence: record.questionOrder,
      stage,
      baselineSupportLevel: level(step.initialSupportLevel),
      maxEffectiveSupportLevel: level(step.actualSupportLevelShown),
      enteredAt: step.stepStartedAt || null,
      firstInteractionAt: step.stepStartedAt || null,
      completedAt: step.stepCompletedAt || null,
      stageEngagementTimeMs: step.stepStartedAt && step.stepCompletedAt
        ? Math.max(0, step.stepCompletedAt - step.stepStartedAt) : null,
      timeToFirstStageInteractionMs: 0,
      timeToFirstHelpMs: step.supportEscalations[0]?.timestamp && step.stepStartedAt
        ? Math.max(0, step.supportEscalations[0].timestamp - step.stepStartedAt)
        : null,
      firstAttemptCorrect,
      finalAnswerCorrect: step.isCorrect,
      selfCorrected: null,
      checkCount: step.checkCount,
      helpRequestCount: step.helpRequestCount,
      directAnswerProvided: step.displayedHints.some((hint) => hint.supportLevel === 'full_support'),
      childCompletedCriticalOperation: null,
      logValid: true,
      systemError: false,
    }
  })
}
