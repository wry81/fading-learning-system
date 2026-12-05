import type {
  CognitiveStage,
  StageInteractionEvent,
  SupportLevel,
  V2ProblemRecord,
} from '../adaptive-v2'

export type WithdrawalDecisionReason = 'exploratory_reduction' | 'reliable_success' | 'fixed_schedule'

export interface WithdrawalExperiencedEvent {
  eventId: string
  eventType: 'withdrawal_experienced'
  participantId: string
  sessionId: number
  condition: 'adaptive_v2' | 'fixed_fading'
  sourceDecisionId: string
  sourceProblemId: string
  experiencedProblemId: string
  experiencedProblemSequence: number
  stage: CognitiveStage
  previousBaselineLevel: SupportLevel
  currentBaselineLevel: SupportLevel
  transition: 'L3_L2' | 'L2_L1' | 'L1_L0'
  decisionReason: WithdrawalDecisionReason
  experiencedAt: number
  sourceDecisionTimestamp: number | null
  algorithmVersion: string
  configurationVersion: string
}

export interface WithdrawalOutcome {
  withdrawalEventId: string
  participantId: string
  sessionId: number
  problemId: string
  problemSequence: number
  stage: CognitiveStage
  previousBaselineLevel: SupportLevel
  currentBaselineLevel: SupportLevel
  maxEffectiveSupportLevel: SupportLevel
  firstAttemptCorrect: boolean | null
  finalAnswerCorrect: boolean | null
  selfCorrected: boolean | null
  helpRequested: boolean
  helpRequestCount: number
  helpRequestLatencyMs: number | null
  checksBeforeFirstHelp: number | null
  childCompletedCriticalOperation: boolean | null
  directAnswerProvided: boolean
  errorOrigin: 'local' | 'upstream' | 'unknown' | 'none'
  evaluationStatus: 'valid' | 'ambiguous' | 'system_error'
  outcomeCategory: 'immediate_independent_success' | 'unassisted_self_correction' |
    'help_initiated_recovery_success' | 'persistent_difficulty' | 'unevaluable'
  q3ResponseCode: string | null
  q3ResponseValue: number | null
}

function reason(record: V2ProblemRecord, stage: CognitiveStage): WithdrawalDecisionReason {
  if (record.condition === 'fixed_fading') return 'fixed_schedule'
  return record.decisions[stage].reason === 'exploratory_fading'
    ? 'exploratory_reduction'
    : 'reliable_success'
}

export function withdrawalFromStageEntry(args: {
  participantId: string
  sessionId: number
  condition: 'adaptive_v2' | 'fixed_fading'
  currentProblemId: string
  currentProblemSequence: number
  currentBaselineLevel: SupportLevel
  stage: CognitiveStage
  enteredAt: number
  previousRecord: V2ProblemRecord | null
}): WithdrawalExperiencedEvent | null {
  const previous = args.previousRecord
  const decision = previous?.decisions[args.stage]
  if (!previous || !decision || decision.nextSupportLevel >= decision.previousSupportLevel) return null
  if (args.currentBaselineLevel !== decision.nextSupportLevel) return null
  const transition = `L${decision.previousSupportLevel}_L${decision.nextSupportLevel}` as WithdrawalExperiencedEvent['transition']
  if (!['L3_L2', 'L2_L1', 'L1_L0'].includes(transition)) return null
  const sourceDecisionId = decision.decisionId ??
    `${previous.problemId}:${args.stage}:decision:${previous.algorithmVersion}`
  return {
    eventId: `withdrawal:${args.participantId}:${args.sessionId}:${args.currentProblemId}:${args.stage}:${sourceDecisionId}`,
    eventType: 'withdrawal_experienced',
    participantId: args.participantId,
    sessionId: args.sessionId,
    condition: args.condition,
    sourceDecisionId,
    sourceProblemId: previous.problemId,
    experiencedProblemId: args.currentProblemId,
    experiencedProblemSequence: args.currentProblemSequence,
    stage: args.stage,
    previousBaselineLevel: decision.previousSupportLevel,
    currentBaselineLevel: decision.nextSupportLevel,
    transition,
    decisionReason: reason(previous, args.stage),
    experiencedAt: args.enteredAt,
    sourceDecisionTimestamp: previous.completedAt ?? null,
    algorithmVersion: previous.algorithmVersion,
    configurationVersion: previous.configurationVersion,
  }
}

function firstEvent(events: StageInteractionEvent[], type: StageInteractionEvent['type']) {
  return events.find((event) => event.type === type) ?? null
}

export function buildWithdrawalOutcome(
  withdrawal: WithdrawalExperiencedEvent,
  record: V2ProblemRecord,
  q3: { responseCode: string; responseValue: number | null } | null = null,
): WithdrawalOutcome {
  const evaluation = record.evaluations[withdrawal.stage]
  const events = record.events[withdrawal.stage].events
  const entered = firstEvent(events, 'stage_entered')
  const help = events.find((event) => event.type === 'help_requested') ?? null
  const checks = events.filter((event) => event.type === 'check_submitted')
  const checksBeforeFirstHelp = help
    ? checks.filter((event) => event.timestamp < help.timestamp).length
    : null
  const logInvalid = evaluation.evaluationStatus !== 'valid' ||
    evaluation.finalAnswerCorrect == null ||
    evaluation.childCompletedCriticalOperation == null ||
    (evaluation.finalAnswerCorrect === false && evaluation.errorOrigin === 'unknown')
  let outcomeCategory: WithdrawalOutcome['outcomeCategory'] = 'unevaluable'
  if (!logInvalid) {
    if (evaluation.helpRequestCount > 0 && evaluation.finalAnswerCorrect === true) {
      outcomeCategory = 'help_initiated_recovery_success'
    } else if (
      evaluation.firstAttemptCorrect === true && evaluation.finalAnswerCorrect === true &&
      evaluation.helpRequestCount === 0 && !evaluation.directAnswerProvided &&
      evaluation.childCompletedCriticalOperation === true
    ) {
      outcomeCategory = 'immediate_independent_success'
    } else if (
      evaluation.firstAttemptCorrect === false && evaluation.finalAnswerCorrect === true &&
      evaluation.selfCorrected === true && evaluation.helpRequestCount === 0 &&
      !evaluation.directAnswerProvided && evaluation.childCompletedCriticalOperation === true
    ) {
      outcomeCategory = 'unassisted_self_correction'
    } else if (evaluation.finalAnswerCorrect === false && evaluation.errorOrigin === 'local') {
      outcomeCategory = 'persistent_difficulty'
    }
  }
  return {
    withdrawalEventId: withdrawal.eventId,
    participantId: record.participantId,
    sessionId: record.sessionId,
    problemId: record.problemId,
    problemSequence: record.problemOrder,
    stage: withdrawal.stage,
    previousBaselineLevel: withdrawal.previousBaselineLevel,
    currentBaselineLevel: withdrawal.currentBaselineLevel,
    maxEffectiveSupportLevel: evaluation.maxEffectiveSupportLevel,
    firstAttemptCorrect: evaluation.firstAttemptCorrect,
    finalAnswerCorrect: evaluation.finalAnswerCorrect,
    selfCorrected: evaluation.selfCorrected,
    helpRequested: evaluation.helpRequestCount > 0,
    helpRequestCount: evaluation.helpRequestCount,
    helpRequestLatencyMs: help && entered ? Math.max(0, help.timestamp - entered.timestamp) : null,
    checksBeforeFirstHelp,
    childCompletedCriticalOperation: evaluation.childCompletedCriticalOperation,
    directAnswerProvided: evaluation.directAnswerProvided,
    errorOrigin: evaluation.errorOrigin,
    evaluationStatus: evaluation.evaluationStatus,
    outcomeCategory,
    q3ResponseCode: q3?.responseCode ?? null,
    q3ResponseValue: q3?.responseValue ?? null,
  }
}
