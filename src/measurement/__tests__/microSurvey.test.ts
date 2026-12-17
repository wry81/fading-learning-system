import { beforeEach, describe, expect, it } from 'vitest'

import type { CognitiveStage, StageDecision, SupportLevel, V2ProblemRecord } from '../../adaptive-v2'
import {
  AI_CONTRIBUTION_OPTIONS,
  DIFFICULTY_OPTIONS,
  NO_AI_CONTRIBUTION_OPTIONS,
  POST_FADE_OPTIONS,
} from '../surveyOptions'
import { ADAPTIVE_V2_CONFIG, E_FIXED_FADING_CONFIG } from '../../adaptive-v2/config'
import { allExperimentVersions, QUESTIONNAIRE_VERSION } from '../../experimentVersions'
import {
  buildQuestionnaireEvents,
  COGNITIVE_STAGES,
  createLegacySurveyContext,
  createV2SurveyContext,
  supportChangesFromV2Record,
} from '../microSurvey'
import type { MicroSurveyContext, SurveyAnswerInput } from '../microSurvey'
import { useMicroSurveyStore } from '../../store/microSurveyStore'
import type { AnswerRecord, StudyCondition } from '../../types'
import { withdrawalFromStageEntry } from '../withdrawal'
import type { WithdrawalExperiencedEvent } from '../withdrawal'

const levels = (level: SupportLevel) => ({
  understand: level,
  structure: level,
  calculate: level,
})

function decision(
  problemId: string,
  stage: CognitiveStage,
  previousSupportLevel: SupportLevel,
  nextSupportLevel: SupportLevel,
  kind: StageDecision['decision'] = 'fade',
): StageDecision {
  return {
    decisionId: `${problemId}:${stage}:decision:test`,
    problemId,
    stage,
    previousSupportLevel,
    nextSupportLevel,
    evidenceType: 'reliable_success',
    consecutiveSuccesses: 2,
    consecutiveDifficulties: 0,
    l3ExplorationStatus: 'succeeded',
    consecutiveUnevaluable: 0,
    counterInterruption: null,
    dataQualityWarning: null,
    decision: kind,
    reason: kind === 'restore' ? 'reliable_difficulty' : 'reliable_success',
    algorithmVersion: ADAPTIVE_V2_CONFIG.algorithmVersion,
    configurationVersion: ADAPTIVE_V2_CONFIG.configurationVersion,
  }
}

function record(
  problemId: string,
  problemOrder: number,
  support: SupportLevel,
  decisions?: Partial<Record<CognitiveStage, StageDecision>>,
  condition: 'adaptive_v2' | 'fixed_fading' = 'adaptive_v2',
): V2ProblemRecord {
  const allDecisions = Object.fromEntries(COGNITIVE_STAGES.map((stage) => [
    stage,
    decisions?.[stage] ?? decision(problemId, stage, support, support, 'maintain'),
  ])) as Record<CognitiveStage, StageDecision>
  const stageRecord = (stage: CognitiveStage) => ({
    problemId,
    stage,
    events: [{
      type: 'stage_completed' as const,
      eventId: `${problemId}:${stage}:current-attempt`,
      problemId,
      stage,
      timestamp: 100 + problemOrder,
      fields: [],
      fieldCorrectness: [],
    }],
  })
  const evaluation = (stage: CognitiveStage) => ({
    stage,
    correctnessStatus: 'correct' as const,
    allCriticalFieldsCorrect: true,
    childCompletedCriticalOperation: true,
    responseBeforeHint: true,
    hintWasNecessary: false,
    helpRequestCount: 0,
    maxEffectiveSupportLevel: support,
    fieldProvenance: [],
    validExposure: true,
    errorType: null,
    errorTypeStatus: 'not_applicable' as const,
    errorOrigin: 'not_applicable' as const,
    upstreamAttributionStatus: 'not_applicable' as const,
    logValidity: 'valid' as const,
  })
  return {
    recordId: `1:${problemId}`,
    participantId: condition === 'adaptive_v2' ? 'D-TEST' : 'E-TEST',
    condition,
    sessionId: 1,
    problemId,
    problemOrder,
    baselineSupportLevels: levels(support),
    nextSupportLevels: levels(support),
    userAnswers: [1],
    correctAnswers: [1],
    isCorrect: true,
    events: Object.fromEntries(COGNITIVE_STAGES.map((stage) => [stage, stageRecord(stage)])) as unknown as V2ProblemRecord['events'],
    evaluations: Object.fromEntries(COGNITIVE_STAGES.map((stage) => [stage, evaluation(stage)])) as unknown as V2ProblemRecord['evaluations'],
    decisions: allDecisions,
    algorithmVersion: condition === 'adaptive_v2' ? ADAPTIVE_V2_CONFIG.algorithmVersion : 'fixed_fading_v2_0.1',
    configurationVersion: condition === 'adaptive_v2'
      ? ADAPTIVE_V2_CONFIG.configurationVersion
      : E_FIXED_FADING_CONFIG.configurationVersion,
    completedAt: 100 + problemOrder,
    reflectionText: '',
    reflectionSkipped: false,
    perceivedOwnership: null,
    perceivedDifficulty: null,
    reflectionSubmittedAt: null,
  }
}

function regularAnswers(context: MicroSurveyContext): SurveyAnswerInput[] {
  return [
    ...COGNITIVE_STAGES.flatMap((stage) => ([
    { questionId: 'Q1_STAGE_CONTRIBUTION' as const, stage, responseCode: 'mostly_self', responseValue: 4, skipped: false, presentedAt: 1000 },
    { questionId: 'Q2_STAGE_DIFFICULTY' as const, stage, responseCode: 'easy', responseValue: 1, skipped: false, presentedAt: 1000 },
    ])),
    ...context.postFade.map(({ stage }) => ({
    questionId: 'Q3_POST_FADE_CONFIDENCE' as const,
    stage,
    responseCode: 'unsure',
    responseValue: 2,
    skipped: false,
    presentedAt: 1000,
    })),
  ]
}

function legacyRecord(condition: StudyCondition): AnswerRecord {
  const step = (actualSupportLevelShown: 'full_support' | 'none') => ({ actualSupportLevelShown })
  return {
    participantId: condition === 'no_ai' ? 'C-TEST' : 'B-TEST',
    condition,
    sessionId: 10,
    questionId: 'Q1',
    questionOrder: 1,
    fadingStageAtTime: condition === 'no_ai' ? 'none' : 'full_support',
    steps: {
      step1: step(condition === 'no_ai' ? 'none' : 'full_support'),
      step2: step(condition === 'no_ai' ? 'none' : 'full_support'),
      step3: step(condition === 'no_ai' ? 'none' : 'full_support'),
    },
  } as unknown as AnswerRecord
}

function experienced(
  previous: V2ProblemRecord,
  current: V2ProblemRecord,
  stages: CognitiveStage[],
): WithdrawalExperiencedEvent[] {
  return stages.flatMap((stage) => {
    const event = withdrawalFromStageEntry({
      participantId: current.participantId,
      sessionId: current.sessionId,
      condition: current.condition,
      currentProblemId: current.problemId,
      currentProblemSequence: current.problemOrder,
      currentBaselineLevel: current.baselineSupportLevels[stage],
      stage,
      enteredAt: 150,
      previousRecord: previous,
    })
    return event ? [event] : []
  })
}

describe('child micro-survey measurement and linking', () => {
  beforeEach(() => useMicroSurveyStore.getState().resetForTests())

  it('uses five fully described, non-numeric-only choices for every question', () => {
    ;[AI_CONTRIBUTION_OPTIONS, NO_AI_CONTRIBUTION_OPTIONS, DIFFICULTY_OPTIONS, POST_FADE_OPTIONS]
      .forEach((options) => {
        expect(options).toHaveLength(5)
        expect(options.map((option) => option.value)).toEqual([1, 2, 3, 4, 5])
        expect(options.every((option) => option.label.length > 0 && !/^\d+$/.test(option.label))).toBe(true)
      })
  })

  it('creates Q1 and Q2 for all three stages after every problem', () => {
    const context = createV2SurveyContext(record('P1', 1, 3))
    const events = buildQuestionnaireEvents(context, regularAnswers(context), 2000)
    expect(events).toHaveLength(6)
    expect(events.filter((event) => event.questionId === 'Q1_STAGE_CONTRIBUTION')).toHaveLength(3)
    expect(events.filter((event) => event.questionId === 'Q2_STAGE_DIFFICULTY')).toHaveLength(3)
    expect(events.every((event) => event.questionnaireType === 'post_problem')).toBe(true)
  })

  it('keeps Continuous Full Support and No AI on Q1/Q2 only', () => {
    for (const condition of ['fixed', 'no_ai'] as const) {
      const context = createLegacySurveyContext(legacyRecord(condition))
      const events = buildQuestionnaireEvents(context, regularAnswers(context), 2000)
      expect(context.postFade).toHaveLength(0)
      expect(events).toHaveLength(6)
      expect(events.every((event) => event.questionId !== 'Q3_POST_FADE_CONFIDENCE')).toBe(true)
      expect(events.every((event) => event.condition === condition)).toBe(true)
    }
  })

  it('shows Q3 only after the child attempts the stage under the previously reduced support', () => {
    const previous = record('P1', 1, 3, {
      understand: decision('P1', 'understand', 3, 2),
    })
    expect(createV2SurveyContext(previous).postFade).toHaveLength(0)

    const current = record('P2', 2, 2)
    const context = createV2SurveyContext(current, experienced(previous, current, ['understand']))
    expect(context.postFade).toEqual([expect.objectContaining({
      stage: 'understand',
      previousSupportLevel: 3,
      newSupportLevel: 2,
      relatedFadingDecisionId: 'P1:understand:decision:test',
      relatedStageAttemptId: 'P2:understand:current-attempt',
    })])
  })

  it('creates one Q3 per faded stage and none for maintain or restore decisions', () => {
    const previous = record('P1', 1, 2, {
      understand: decision('P1', 'understand', 2, 1),
      structure: decision('P1', 'structure', 2, 1),
      calculate: decision('P1', 'calculate', 2, 3, 'restore'),
    })
    const current = record('P2', 2, 1)
    const context = createV2SurveyContext(current, experienced(previous, current, ['understand', 'structure']))
    expect(context.postFade.map((item) => item.stage)).toEqual(['understand', 'structure'])
  })

  it('keeps Q3 when effective support later returns to the old level', () => {
    const previous = record('P1', 1, 3, {
      understand: decision('P1', 'understand', 3, 2),
    })
    const currentAfterHelp = record('P2', 2, 2)
    currentAfterHelp.evaluations.understand.maxEffectiveSupportLevel = 3
    const withdrawals = experienced(previous, currentAfterHelp, ['understand'])
    expect(createV2SurveyContext(currentAfterHelp, withdrawals).postFade).toHaveLength(1)
  })

  it('keeps Q3 for a stage where the child actively requested help', () => {
    const previous = record('P1', 1, 3, {
      understand: decision('P1', 'understand', 3, 2),
    })
    const current = record('P2', 2, 2)
    current.evaluations.understand.helpRequestCount = 1
    const withdrawals = experienced(previous, current, ['understand'])
    expect(createV2SurveyContext(current, withdrawals).postFade[0]).toMatchObject({
      helpRequestedAfterWithdrawal: true,
      helpRequestCountAfterWithdrawal: 1,
    })
  })

  it('records selected answers, response time, condition, versions, and traceable links', () => {
    const previous = record('P1', 1, 3, {
      calculate: decision('P1', 'calculate', 3, 2),
    })
    const current = record('P2', 2, 2)
    const context = createV2SurveyContext(current, experienced(previous, current, ['calculate']))
    const answers = regularAnswers(context)
    answers[0] = { ...answers[0]!, responseCode: 'mostly_self', responseValue: 4, skipped: false }
    const events = buildQuestionnaireEvents(context, answers, 2500)
    expect(events[0]).toMatchObject({
      skipped: false,
      responseCode: 'mostly_self',
      responseValue: 4,
      responseTimeMs: 1500,
      condition: 'adaptive_v2',
      questionnaireVersion: QUESTIONNAIRE_VERSION,
      algorithmVersion: ADAPTIVE_V2_CONFIG.algorithmVersion,
    })
    expect(events.find((event) => event.questionId === 'Q3_POST_FADE_CONFIDENCE')).toMatchObject({
      relatedFadingDecisionId: 'P1:calculate:decision:test',
      relatedStageAttemptId: 'P2:calculate:current-attempt',
      supportChangeDirection: 'decrease',
    })
  })

  it('is idempotent across refresh/repeated submission and preserves first presentation time', () => {
    const store = useMicroSurveyStore.getState()
    expect(store.markPresented('event', 100)).toBe(100)
    expect(useMicroSurveyStore.getState().markPresented('event', 999)).toBe(100)
    const context = createV2SurveyContext(record('P1', 1, 3))
    const events = buildQuestionnaireEvents(context, regularAnswers(context), 2000)
    store.saveResponses(events)
    useMicroSurveyStore.getState().saveResponses(events.map((event) => ({
      ...event,
      responseCode: 'attempted_overwrite',
    })))
    expect(useMicroSurveyStore.getState().responses).toHaveLength(6)
    expect(useMicroSurveyStore.getState().responses[0]?.responseCode).toBe('mostly_self')
  })

  it('creates one anonymous four-character recording sync code per session', () => {
    const first = useMicroSurveyStore.getState().ensureRecordingSync('D-TEST', 77)
    const second = useMicroSurveyStore.getState().ensureRecordingSync('D-TEST', 77)
    expect(second).toEqual(first)
    expect(first.visibleCode).toMatch(/^[A-Z2-9]{4}$/)
    expect(first.visibleCode).not.toContain('D-TEST')
    expect(useMicroSurveyStore.getState().recordingSyncEvents).toHaveLength(1)
  })

  it('keeps questionnaire storage observational and does not mutate learner records or decisions', () => {
    const previous = record('P1', 1, 3, { understand: decision('P1', 'understand', 3, 2) })
    const current = record('P2', 2, 2)
    const before = JSON.stringify({ previous, current })
    const context = createV2SurveyContext(current, experienced(previous, current, ['understand']))
    useMicroSurveyStore.getState().saveResponses(buildQuestionnaireEvents(context, regularAnswers(context)))
    expect(JSON.stringify({ previous, current })).toBe(before)
  })

  it('logs fixed-schedule transitions separately and keeps all condition versions explicit', () => {
    const fixed = record('E-P2', 2, 3, {
      understand: decision('E-P2', 'understand', 3, 2, 'fixed_schedule'),
      structure: decision('E-P2', 'structure', 3, 2, 'fixed_schedule'),
      calculate: decision('E-P2', 'calculate', 3, 2, 'fixed_schedule'),
    }, 'fixed_fading')
    const changes = supportChangesFromV2Record(fixed)
    expect(changes).toHaveLength(3)
    expect(changes.every((event) => event.source === 'fixed_schedule' && event.reason === 'fixed_schedule')).toBe(true)
    const versions = allExperimentVersions()
    expect(Object.keys(versions)).toEqual(['fading', 'fixed', 'no_ai', 'adaptive_v2', 'fixed_fading'])
    expect(versions.fixed_fading.configurationVersion).toBe(E_FIXED_FADING_CONFIG.configurationVersion)
    expect(versions.adaptive_v2.algorithmVersion).toBe(record('D-P1', 1, 3).algorithmVersion)
  })
})
