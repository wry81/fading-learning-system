import type { CognitiveStage, StageDecision, SupportLevel, V2ProblemRecord } from '../adaptive-v2'
import { getExperimentVersion, QUESTIONNAIRE_VERSION } from '../experimentVersions'
import type { AnswerRecord, StudyCondition } from '../types'
import type { WithdrawalExperiencedEvent } from './withdrawal'

export type QuestionnaireType = 'post_problem' | 'post_fade'
export type QuestionnaireQuestionId =
  | 'Q1_STAGE_CONTRIBUTION'
  | 'Q2_STAGE_DIFFICULTY'
  | 'Q3_POST_FADE_CONFIDENCE'
export type SupportChangeDirection = 'decrease' | 'restore' | 'increase' | 'unchanged' | 'not_applicable'
export type SupportChangeSource = 'adaptive_v2' | 'fixed_schedule' | 'child_request' | 'not_applicable'

export interface QuestionnaireResponseEvent {
  eventId: string
  eventType: 'questionnaire_response'
  questionnaireType: QuestionnaireType
  questionId: QuestionnaireQuestionId
  participantId: string
  sessionId: number
  condition: StudyCondition
  problemId: string
  problemSequence: number
  stage: CognitiveStage
  supportLevelAtResponse: SupportLevel
  previousSupportLevel: SupportLevel | null
  newSupportLevel: SupportLevel | null
  supportChangeDirection: SupportChangeDirection
  supportChangeSource: SupportChangeSource
  responseCode: string
  responseValue: number | null
  presentedAt: string
  answeredAt: string
  presentedAtMs: number
  answeredAtMs: number
  responseTimeMs: number
  skipped: boolean
  relatedFadingDecisionId: string | null
  relatedStageAttemptId: string | null
  relatedWithdrawalEventId: string | null
  effectiveSupportLevelAtCompletion: SupportLevel
  helpRequestedAfterWithdrawal: boolean
  helpRequestCountAfterWithdrawal: number
  stageCompletedAt: number | null
  presentationDelayAfterStageCompletionMs: number | null
  algorithmName: string
  algorithmVersion: string
  configurationVersion: string | null
  questionnaireVersion: string
}

export interface SupportChangeEvent {
  eventId: string
  eventType: 'support_change'
  eventMeaning: 'support_decision_change' | 'learner_support_recovery'
  participantId: string
  sessionId: number
  condition: StudyCondition
  problemId: string
  problemSequence: number
  stage: CognitiveStage
  previousSupportLevel: SupportLevel
  newSupportLevel: SupportLevel
  direction: 'decrease' | 'restore' | 'increase'
  reason: 'exploratory_reduction' | 'reliable_success' | 'reliable_difficulty' | 'fixed_schedule' | 'child_request'
  source: Exclude<SupportChangeSource, 'not_applicable'> | 'adaptive_v1'
  decisionId: string
  timestamp: string
  timestampMs: number
  algorithmName: string
  algorithmVersion: string
  configurationVersion: string | null
}

export interface SurveyStageContext {
  stage: CognitiveStage
  supportLevelAtResponse: SupportLevel
  relatedStageAttemptId: string | null
  stageCompletedAt: number | null
}

export interface PostFadeSurveyContext extends SurveyStageContext {
  previousSupportLevel: SupportLevel
  newSupportLevel: SupportLevel
  supportChangeSource: 'adaptive_v2' | 'fixed_schedule'
  relatedFadingDecisionId: string
  relatedWithdrawalEventId: string
  effectiveSupportLevelAtCompletion: SupportLevel
  helpRequestedAfterWithdrawal: boolean
  helpRequestCountAfterWithdrawal: number
}

export interface MicroSurveyContext {
  participantId: string
  sessionId: number
  condition: StudyCondition
  problemId: string
  problemSequence: number
  stages: Record<CognitiveStage, SurveyStageContext>
  postFade: PostFadeSurveyContext[]
}

export interface SurveyAnswerInput {
  questionId: QuestionnaireQuestionId
  stage: CognitiveStage
  responseCode: string
  responseValue: number | null
  skipped: boolean
  presentedAt: number
}

export const COGNITIVE_STAGES: CognitiveStage[] = ['understand', 'structure', 'calculate']

export const STAGE_LABELS: Record<CognitiveStage, { contribution: string; difficulty: string; fade: string }> = {
  understand: { contribution: '读题理解阶段', difficulty: '读题理解阶段', fade: '读题理解阶段' },
  structure: { contribution: '列份数关系阶段', difficulty: '列份数关系阶段', fade: '列份数关系阶段' },
  calculate: { contribution: '计算并作答阶段', difficulty: '计算并作答阶段', fade: '计算并作答阶段' },
}

export function questionnaireEventId(
  context: MicroSurveyContext,
  questionId: QuestionnaireQuestionId,
  stage: CognitiveStage,
): string {
  return `${context.participantId}:${context.sessionId}:${context.problemId}:${QUESTIONNAIRE_VERSION}:${questionId}:${stage}`
}

export function fadingStageToSupportLevel(stage: AnswerRecord['fadingStageAtTime']): SupportLevel {
  return ({ full_support: 3, partial: 2, minimal: 1, none: 0 } as const)[stage]
}

function v2StageAttemptId(record: V2ProblemRecord, stage: CognitiveStage): string | null {
  const completion = record.events[stage].events.findLast(
    (event) => event.type === 'stage_completed_actual',
  ) ?? record.events[stage].events.findLast((event) => event.type === 'stage_completed')
  return completion?.eventId ?? null
}

function v2StageCompletedAt(record: V2ProblemRecord, stage: CognitiveStage): number | null {
  const completion = record.events[stage].events.findLast(
    (event) => event.type === 'stage_completed_actual',
  ) ?? record.events[stage].events.findLast((event) => event.type === 'stage_completed')
  return completion?.timestamp ?? null
}

export function createV2SurveyContext(
  record: V2ProblemRecord,
  withdrawals: WithdrawalExperiencedEvent[] = [],
): MicroSurveyContext {
  const source = record.condition === 'adaptive_v2' ? 'adaptive_v2' : 'fixed_schedule'
  const stages = Object.fromEntries(COGNITIVE_STAGES.map((stage) => [stage, {
    stage,
    supportLevelAtResponse: record.evaluations[stage].maxEffectiveSupportLevel,
    relatedStageAttemptId: v2StageAttemptId(record, stage),
    stageCompletedAt: v2StageCompletedAt(record, stage),
  }])) as Record<CognitiveStage, SurveyStageContext>
  const postFade = COGNITIVE_STAGES.flatMap((stage): PostFadeSurveyContext[] => {
    const withdrawal = withdrawals.find((event) =>
      event.experiencedProblemId === record.problemId && event.stage === stage)
    if (!withdrawal) return []
    return [{
      ...stages[stage],
      previousSupportLevel: withdrawal.previousBaselineLevel,
      newSupportLevel: withdrawal.currentBaselineLevel,
      supportLevelAtResponse: stages[stage].supportLevelAtResponse,
      supportChangeSource: source,
      relatedFadingDecisionId: withdrawal.sourceDecisionId,
      relatedWithdrawalEventId: withdrawal.eventId,
      effectiveSupportLevelAtCompletion: record.evaluations[stage].maxEffectiveSupportLevel,
      helpRequestedAfterWithdrawal: record.evaluations[stage].helpRequestCount > 0,
      helpRequestCountAfterWithdrawal: record.evaluations[stage].helpRequestCount,
    }]
  })
  return {
    participantId: record.participantId,
    sessionId: record.sessionId,
    condition: record.condition,
    problemId: record.problemId,
    problemSequence: record.problemOrder,
    stages,
    postFade,
  }
}

export function createLegacySurveyContext(record: AnswerRecord): MicroSurveyContext {
  const stepMap = {
    understand: record.steps.step1,
    structure: record.steps.step2,
    calculate: record.steps.step3,
  }
  const stages = Object.fromEntries(COGNITIVE_STAGES.map((stage) => [stage, {
    stage,
    supportLevelAtResponse: fadingStageToSupportLevel(stepMap[stage].actualSupportLevelShown),
    relatedStageAttemptId: `${record.sessionId}:${record.questionId}:${stage}:legacy-stage-attempt`,
    stageCompletedAt: stepMap[stage].stepCompletedAt ?? null,
  }])) as Record<CognitiveStage, SurveyStageContext>
  return {
    participantId: record.participantId,
    sessionId: record.sessionId,
    condition: record.condition,
    problemId: record.questionId,
    problemSequence: record.questionOrder,
    stages,
    postFade: [],
  }
}

export function buildQuestionnaireEvents(
  context: MicroSurveyContext,
  answers: SurveyAnswerInput[],
  answeredAt = Date.now(),
): QuestionnaireResponseEvent[] {
  const version = getExperimentVersion(context.condition)
  return answers.map((answer) => {
    const fade = answer.questionId === 'Q3_POST_FADE_CONFIDENCE'
      ? context.postFade.find((item) => item.stage === answer.stage) ?? null
      : null
    const stage = context.stages[answer.stage]
    return {
      eventId: questionnaireEventId(context, answer.questionId, answer.stage),
      eventType: 'questionnaire_response',
      questionnaireType: fade ? 'post_fade' : 'post_problem',
      questionId: answer.questionId,
      participantId: context.participantId,
      sessionId: context.sessionId,
      condition: context.condition,
      problemId: context.problemId,
      problemSequence: context.problemSequence,
      stage: answer.stage,
      supportLevelAtResponse: fade?.supportLevelAtResponse ?? stage.supportLevelAtResponse,
      previousSupportLevel: fade?.previousSupportLevel ?? null,
      newSupportLevel: fade?.newSupportLevel ?? null,
      supportChangeDirection: fade ? 'decrease' : 'not_applicable',
      supportChangeSource: fade?.supportChangeSource ?? 'not_applicable',
      responseCode: answer.skipped ? '' : answer.responseCode,
      responseValue: answer.skipped ? null : answer.responseValue,
      presentedAt: new Date(answer.presentedAt).toISOString(),
      answeredAt: new Date(answeredAt).toISOString(),
      presentedAtMs: answer.presentedAt,
      answeredAtMs: answeredAt,
      responseTimeMs: Math.max(0, answeredAt - answer.presentedAt),
      skipped: answer.skipped,
      relatedFadingDecisionId: fade?.relatedFadingDecisionId ?? null,
      relatedStageAttemptId: fade?.relatedStageAttemptId ?? stage.relatedStageAttemptId,
      relatedWithdrawalEventId: fade?.relatedWithdrawalEventId ?? null,
      effectiveSupportLevelAtCompletion: fade?.effectiveSupportLevelAtCompletion ?? stage.supportLevelAtResponse,
      helpRequestedAfterWithdrawal: fade?.helpRequestedAfterWithdrawal ?? false,
      helpRequestCountAfterWithdrawal: fade?.helpRequestCountAfterWithdrawal ?? 0,
      stageCompletedAt: fade?.stageCompletedAt ?? stage.stageCompletedAt,
      presentationDelayAfterStageCompletionMs: (fade?.stageCompletedAt ?? stage.stageCompletedAt) == null
        ? null
        : Math.max(0, answer.presentedAt - (fade?.stageCompletedAt ?? stage.stageCompletedAt)!),
      ...version,
    }
  })
}

function supportChangeReason(decision: StageDecision, condition: 'adaptive_v2' | 'fixed_fading'):
SupportChangeEvent['reason'] {
  if (condition === 'fixed_fading') return 'fixed_schedule'
  if (decision.reason === 'exploratory_fading') return 'exploratory_reduction'
  if (decision.decision === 'restore') return 'reliable_difficulty'
  return 'reliable_success'
}

export function supportChangesFromV2Record(record: V2ProblemRecord): SupportChangeEvent[] {
  const version = getExperimentVersion(record.condition)
  return COGNITIVE_STAGES.flatMap((stage): SupportChangeEvent[] => {
    const decision = record.decisions[stage]
    if (decision.nextSupportLevel === decision.previousSupportLevel) return []
    const direction = decision.nextSupportLevel < decision.previousSupportLevel ? 'decrease' : 'restore'
    const decisionId = decision.decisionId ??
      `${record.problemId}:${stage}:decision:${record.algorithmVersion}`
    return [{
      eventId: `support:${record.participantId}:${record.sessionId}:${decisionId}`,
      eventType: 'support_change',
      eventMeaning: 'support_decision_change',
      participantId: record.participantId,
      sessionId: record.sessionId,
      condition: record.condition,
      problemId: record.problemId,
      problemSequence: record.problemOrder,
      stage,
      previousSupportLevel: decision.previousSupportLevel,
      newSupportLevel: decision.nextSupportLevel,
      direction,
      reason: supportChangeReason(decision, record.condition),
      source: record.condition === 'adaptive_v2' ? 'adaptive_v2' : 'fixed_schedule',
      decisionId,
      timestamp: new Date(record.completedAt).toISOString(),
      timestampMs: record.completedAt,
      algorithmName: version.algorithmName,
      algorithmVersion: version.algorithmVersion,
      configurationVersion: version.configurationVersion,
    }]
  })
}

export function childRequestSupportChange(args: {
  participantId: string
  sessionId: number
  condition: 'adaptive_v2' | 'fixed_fading'
  problemId: string
  problemSequence: number
  stage: CognitiveStage
  previousSupportLevel: SupportLevel
  newSupportLevel: SupportLevel
  eventId: string
  timestamp: number
}): SupportChangeEvent {
  const version = getExperimentVersion(args.condition)
  return {
    eventId: `support:${args.participantId}:${args.sessionId}:${args.eventId}`,
    eventType: 'support_change',
    eventMeaning: 'learner_support_recovery',
    participantId: args.participantId,
    sessionId: args.sessionId,
    condition: args.condition,
    problemId: args.problemId,
    problemSequence: args.problemSequence,
    stage: args.stage,
    previousSupportLevel: args.previousSupportLevel,
    newSupportLevel: args.newSupportLevel,
    direction: 'increase',
    reason: 'child_request',
    source: 'child_request',
    decisionId: args.eventId,
    timestamp: new Date(args.timestamp).toISOString(),
    timestampMs: args.timestamp,
    algorithmName: version.algorithmName,
    algorithmVersion: version.algorithmVersion,
    configurationVersion: version.configurationVersion,
  }
}

export function supportChangesFromLegacyRecord(record: AnswerRecord): SupportChangeEvent[] {
  if (record.condition !== 'fading' || !record.bkt.fadingTransitionOccurred) return []
  const previous = fadingStageToSupportLevel(record.bkt.fadingStageBefore)
  const next = fadingStageToSupportLevel(record.bkt.fadingStageAfter)
  if (previous === next) return []
  const version = getExperimentVersion(record.condition)
  const direction = next < previous ? 'decrease' : 'restore'
  return COGNITIVE_STAGES.map((stage) => {
    const decisionId = `${record.sessionId}:${record.questionId}:${stage}:adaptive_v1_transition`
    return {
      eventId: `support:${record.participantId}:${record.sessionId}:${decisionId}`,
      eventType: 'support_change',
      eventMeaning: 'support_decision_change',
      participantId: record.participantId,
      sessionId: record.sessionId,
      condition: record.condition,
      problemId: record.questionId,
      problemSequence: record.questionOrder,
      stage,
      previousSupportLevel: previous,
      newSupportLevel: next,
      direction,
      reason: direction === 'decrease' ? 'reliable_success' : 'reliable_difficulty',
      source: 'adaptive_v1',
      decisionId,
      timestamp: new Date(record.submittedAt).toISOString(),
      timestampMs: record.submittedAt,
      algorithmName: version.algorithmName,
      algorithmVersion: version.algorithmVersion,
      configurationVersion: version.configurationVersion,
    }
  })
}
