import { beforeEach, describe, expect, it } from 'vitest'

import { deriveDeterministicAttributions } from '../../adaptive-v2/upstreamAttribution'
import type {
  CognitiveStage,
  StageDecision,
  StageEvaluation,
  StageEventLog,
  SupportLevel,
  V2ProblemRecord,
} from '../../adaptive-v2'
import { ADAPTIVE_V2_CONFIG, E_FIXED_FADING_CONFIG } from '../../adaptive-v2/config'
import { completeV2Problem } from '../../adaptive-v2/v2LearningController'
import { createAdaptiveV2LearnerState } from '../../adaptive-v2/adaptiveFadingEngine'
import { commonStageRecordsFromV2 } from '../commonStageProcess'
import {
  buildWithdrawalOutcome,
  withdrawalFromStageEntry,
} from '../withdrawal'
import type { WithdrawalExperiencedEvent } from '../withdrawal'
import { useAdaptiveV2Store } from '../../store/adaptiveV2Store'
import { useMicroSurveyStore } from '../../store/microSurveyStore'

const stages: CognitiveStage[] = ['understand', 'structure', 'calculate']
const levels = (value: SupportLevel) => ({ understand: value, structure: value, calculate: value })

function decision(stage: CognitiveStage, from: SupportLevel, to: SupportLevel, kind: StageDecision['decision'] = 'fade'): StageDecision {
  return {
    decisionId: `P1:${stage}:decision:v2`, problemId: 'P1', stage,
    previousSupportLevel: from, nextSupportLevel: to, evidenceType: 'reliable_success',
    consecutiveSuccesses: 2, consecutiveDifficulties: 0, l3ExplorationStatus: 'succeeded',
    consecutiveUnevaluable: 0, counterInterruption: null, dataQualityWarning: null,
    decision: kind, reason: kind === 'restore' ? 'repeated_difficulty' : 'stable_success',
    algorithmVersion: ADAPTIVE_V2_CONFIG.algorithmVersion,
    configurationVersion: ADAPTIVE_V2_CONFIG.configurationVersion,
  }
}

function evaluation(stage: CognitiveStage, overrides: Partial<StageEvaluation> = {}): StageEvaluation {
  return {
    stage, firstAttemptCorrect: true, finalAnswerCorrect: true, errorType: null,
    errorOrigin: 'none', baselineSupportLevel: 2, maxEffectiveSupportLevel: 2,
    helpRequestCount: 0, selfCorrected: false, responseBeforeHint: true,
    childCompletedCriticalOperation: true, directAnswerProvided: false,
    assessmentConfidence: 'high', evaluationStatus: 'valid', assessmentIssue: null,
    validExposure: true, ...overrides,
  }
}

function log(stage: CognitiveStage, correctness: boolean, values: Record<string, string> = {}): StageEventLog {
  const fields = Object.entries(values).map(([fieldId, value]) => ({ fieldId, value, source: 'child_entered' as const, critical: true }))
  return {
    problemId: 'P2', stage,
    events: [
      { type: 'stage_started', eventId: `${stage}:legacy-start`, problemId: 'P2', stage, timestamp: 1, baselineSupportLevel: 2 },
      { type: 'stage_entered', eventId: `${stage}:entered`, problemId: 'P2', stage, timestamp: 10, baselineSupportLevel: 2 },
      { type: 'stage_first_interaction', eventId: `${stage}:first`, problemId: 'P2', stage, timestamp: 15, interactionType: 'field_change' },
      { type: 'check_submitted', eventId: `${stage}:check`, problemId: 'P2', stage, timestamp: 20, checkIndex: 1, fields, fieldCorrectness: fields.map(() => correctness) },
      { type: 'stage_completed_actual', eventId: `${stage}:actual-complete`, problemId: 'P2', stage, timestamp: 30, completionReason: 'confirmed_correct' },
      { type: 'stage_completed', eventId: `${stage}:complete`, problemId: 'P2', stage, timestamp: 31, fields, fieldCorrectness: fields.map(() => correctness) },
    ],
  }
}

function record(overrides: {
  condition?: 'adaptive_v2' | 'fixed_fading'
  decisions?: Partial<Record<CognitiveStage, StageDecision>>
  evaluations?: Partial<Record<CognitiveStage, StageEvaluation>>
  logs?: Partial<Record<CognitiveStage, StageEventLog>>
} = {}): V2ProblemRecord {
  const condition = overrides.condition ?? 'adaptive_v2'
  return {
    recordId: '1:P1', participantId: condition === 'adaptive_v2' ? 'D1' : 'E1', condition,
    sessionId: 1, problemId: 'P1', problemOrder: 1,
    baselineSupportLevels: levels(3), nextSupportLevels: levels(2),
    userAnswers: [1], correctAnswers: [1], isCorrect: true,
    events: Object.fromEntries(stages.map((stage) => [stage, overrides.logs?.[stage] ?? log(stage, true)])) as Record<CognitiveStage, StageEventLog>,
    evaluations: Object.fromEntries(stages.map((stage) => [stage, overrides.evaluations?.[stage] ?? evaluation(stage)])) as Record<CognitiveStage, StageEvaluation>,
    decisions: Object.fromEntries(stages.map((stage) => [stage, overrides.decisions?.[stage] ?? decision(stage, 3, 3, 'maintain')])) as Record<CognitiveStage, StageDecision>,
    upstreamAttributions: [], algorithmVersion: condition === 'adaptive_v2' ? ADAPTIVE_V2_CONFIG.algorithmVersion : 'fixed_fading_v2_0.1',
    configurationVersion: condition === 'adaptive_v2' ? ADAPTIVE_V2_CONFIG.configurationVersion : E_FIXED_FADING_CONFIG.configurationVersion,
    completedAt: 100, reflectionText: '', reflectionSkipped: false,
    perceivedOwnership: null, perceivedDifficulty: null, reflectionSubmittedAt: null,
  }
}

function withdrawal(): WithdrawalExperiencedEvent {
  return {
    eventId: 'withdrawal:D1:1:P2:understand:P1:understand:decision:v2',
    eventType: 'withdrawal_experienced', participantId: 'D1', sessionId: 1,
    condition: 'adaptive_v2', sourceDecisionId: 'P1:understand:decision:v2',
    sourceProblemId: 'P1', experiencedProblemId: 'P2', experiencedProblemSequence: 2,
    stage: 'understand', previousBaselineLevel: 3, currentBaselineLevel: 2,
    transition: 'L3_L2', decisionReason: 'reliable_success', experiencedAt: 10,
    sourceDecisionTimestamp: 100, algorithmVersion: ADAPTIVE_V2_CONFIG.algorithmVersion,
    configurationVersion: ADAPTIVE_V2_CONFIG.configurationVersion,
  }
}

describe('support decision versus experienced withdrawal', () => {
  beforeEach(() => {
    useAdaptiveV2Store.getState().resetForTests()
    useMicroSurveyStore.getState().resetForTests()
  })
  it('creates experience only on the next matching stage entry and links the decision', () => {
    const previous = record({ decisions: { understand: decision('understand', 3, 2) } })
    const event = withdrawalFromStageEntry({
      participantId: 'D1', sessionId: 1, condition: 'adaptive_v2', currentProblemId: 'P2',
      currentProblemSequence: 2, currentBaselineLevel: 2, stage: 'understand', enteredAt: 200,
      previousRecord: previous,
    })
    expect(event).toMatchObject({
      sourceDecisionId: 'P1:understand:decision:v2', sourceProblemId: 'P1',
      experiencedProblemId: 'P2', transition: 'L3_L2',
    })
  })

  it('does not create experience for maintain, restore, or a baseline mismatch', () => {
    const maintained = record()
    const restored = record({ decisions: { understand: decision('understand', 2, 3, 'restore') } })
    const args = { participantId: 'D1', sessionId: 1, condition: 'adaptive_v2' as const, currentProblemId: 'P2', currentProblemSequence: 2, currentBaselineLevel: 2 as const, stage: 'understand' as const, enteredAt: 200 }
    expect(withdrawalFromStageEntry({ ...args, previousRecord: maintained })).toBeNull()
    expect(withdrawalFromStageEntry({ ...args, previousRecord: restored })).toBeNull()
    const faded = record({ decisions: { understand: decision('understand', 3, 2) } })
    expect(withdrawalFromStageEntry({ ...args, currentBaselineLevel: 1, previousRecord: faded })).toBeNull()
  })

  it('supports fixed fading with the fixed policy reason', () => {
    const previous = record({ condition: 'fixed_fading', decisions: { understand: decision('understand', 3, 2, 'fixed_schedule') } })
    const event = withdrawalFromStageEntry({ participantId: 'E1', sessionId: 1, condition: 'fixed_fading', currentProblemId: 'P2', currentProblemSequence: 2, currentBaselineLevel: 2, stage: 'understand', enteredAt: 200, previousRecord: previous })
    expect(event?.decisionReason).toBe('fixed_schedule')
  })

  it('creates one persisted withdrawal and one lifecycle event across repeated rendering', () => {
    const store = useAdaptiveV2Store.getState()
    store.initializeParticipant('D1', 'adaptive_v2', 1)
    store.startProblem('D1', 'P2', 2, levels(2))
    const previous = record({ decisions: { understand: decision('understand', 3, 2) } })
    useAdaptiveV2Store.setState((state) => ({
      participants: {
        ...state.participants,
        D1: { ...state.participants.D1!, records: [previous] },
      },
    }))
    const timestamp = Date.now() + 10
    ;['first-render', 'refresh-render'].forEach((suffix) => {
      useAdaptiveV2Store.getState().appendEvent('D1', {
        type: 'stage_entered', eventId: `entered:${suffix}`, problemId: 'P2',
        stage: 'understand', timestamp, baselineSupportLevel: 2,
      })
      useAdaptiveV2Store.getState().appendEvent('D1', {
        type: 'stage_first_interaction', eventId: `first:${suffix}`, problemId: 'P2',
        stage: 'understand', timestamp: timestamp + 1, interactionType: 'field_focus',
      })
      useAdaptiveV2Store.getState().appendEvent('D1', {
        type: 'stage_completed_actual', eventId: `complete:${suffix}`, problemId: 'P2',
        stage: 'understand', timestamp: timestamp + 2, completionReason: 'confirmed_correct',
      })
    })
    expect(useMicroSurveyStore.getState().withdrawalExperiencedEvents).toHaveLength(1)
    const events = useAdaptiveV2Store.getState().participants.D1!.activeProblem!.logs.understand.events
    expect(events.filter((event) => event.type === 'stage_entered')).toHaveLength(1)
    expect(events.filter((event) => event.type === 'stage_first_interaction')).toHaveLength(1)
    expect(events.filter((event) => event.type === 'stage_completed_actual')).toHaveLength(1)
  })
})

describe('actual stage timing and withdrawal outcomes', () => {
  it('derives actual engagement timing from entered, first interaction, and actual completion', () => {
    const current = record()
    const summary = commonStageRecordsFromV2(current)[0]!
    expect(summary).toMatchObject({ enteredAt: 10, firstInteractionAt: 15, completedAt: 30, stageEngagementTimeMs: 20, timeToFirstStageInteractionMs: 5 })
  })

  it('classifies immediate independent success', () => {
    const current = record({ evaluations: { understand: evaluation('understand') } })
    expect(buildWithdrawalOutcome(withdrawal(), current).outcomeCategory).toBe('immediate_independent_success')
  })

  it('classifies unassisted self-correction', () => {
    const current = record({ evaluations: { understand: evaluation('understand', { firstAttemptCorrect: false, selfCorrected: true }) } })
    expect(buildWithdrawalOutcome(withdrawal(), current).outcomeCategory).toBe('unassisted_self_correction')
  })

  it('classifies help-initiated recovery even when effective support increases', () => {
    const current = record({
      evaluations: { understand: evaluation('understand', { helpRequestCount: 1, maxEffectiveSupportLevel: 3 }) },
      logs: { understand: { ...log('understand', true), events: [...log('understand', true).events, { type: 'help_requested', eventId: 'help', problemId: 'P2', stage: 'understand', timestamp: 25, fromSupportLevel: 2, toSupportLevel: 3 }] } },
    })
    expect(buildWithdrawalOutcome(withdrawal(), current)).toMatchObject({ outcomeCategory: 'help_initiated_recovery_success', helpRequested: true })
  })

  it('classifies local persistent difficulty and keeps unknown upstream effects unevaluable', () => {
    const local = record({ evaluations: { understand: evaluation('understand', { firstAttemptCorrect: false, finalAnswerCorrect: false, selfCorrected: false, errorOrigin: 'local' }) } })
    expect(buildWithdrawalOutcome(withdrawal(), local).outcomeCategory).toBe('persistent_difficulty')
    const unknown = record({ evaluations: { understand: evaluation('understand', { finalAnswerCorrect: false, errorOrigin: 'unknown' }) } })
    expect(buildWithdrawalOutcome(withdrawal(), unknown).outcomeCategory).toBe('unevaluable')
  })

  it('does not classify an AI-provided answer as independent success', () => {
    const current = record({ evaluations: { understand: evaluation('understand', { directAnswerProvided: true }) } })
    expect(buildWithdrawalOutcome(withdrawal(), current).outcomeCategory).toBe('unevaluable')
  })
})

describe('deterministic upstream attribution', () => {
  it('marks downstream errors local when the upstream stage is correct', () => {
    const result = deriveDeterministicAttributions({
      understand: log('understand', true, { multiplier: '2' }),
      structure: log('structure', false, { larger_parts: '3' }),
      calculate: log('calculate', false, { parts_operand: '3' }),
    })
    expect(result[0]).toMatchObject({ impact: 'not_caused', ruleId: 'upstream_understand_correct_v1' })
  })

  it('marks copied multiplier and combined-parts errors as caused only with rule IDs', () => {
    const result = deriveDeterministicAttributions({
      understand: log('understand', false, { multiplier: '3' }),
      structure: log('structure', false, { larger_parts: '3', combined_parts: '5' }),
      calculate: log('calculate', false, { parts_operand: '5' }),
    })
    expect(result[0]).toMatchObject({ impact: 'caused', ruleId: 'incorrect_multiplier_copied_to_larger_parts_v1' })
    expect(result[1]).toMatchObject({ impact: 'caused', ruleId: 'incorrect_combined_parts_used_in_calculation_v1' })
  })

  it('retains unknown with a null rule ID when propagation cannot be proved', () => {
    const result = deriveDeterministicAttributions({
      understand: log('understand', false, { multiplier: '3' }),
      structure: log('structure', false, { larger_parts: '4' }),
      calculate: log('calculate', false, { parts_operand: '7' }),
    })
    expect(result.every((item) => item.impact === 'unknown' && item.ruleId == null)).toBe(true)
  })

  it('preserves the raw attribution records in the completed problem record', () => {
    const logs = {
      understand: log('understand', true, { multiplier: '2' }),
      structure: log('structure', false, { larger_parts: '3' }),
      calculate: log('calculate', false, { parts_operand: '3' }),
    }
    const attributions = deriveDeterministicAttributions(logs)
    const result = completeV2Problem({
      participantId: 'D1', condition: 'adaptive_v2', sessionId: 1,
      problemId: 'P2', problemOrder: 2, baselineSupportLevels: levels(2),
      logs, learnerState: createAdaptiveV2LearnerState(), answers: [1], correctAnswers: [1],
      attributions,
    })
    expect(result.record.upstreamAttributions).toEqual(attributions)
  })
})
