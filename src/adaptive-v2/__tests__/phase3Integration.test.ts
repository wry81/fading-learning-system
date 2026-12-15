import { beforeEach, describe, expect, it } from 'vitest'

import {
  appendStageEvent,
  completeV2Problem,
  createAdaptiveV2LearnerState,
  createStageEventLog,
  evaluateProblemEventLogs,
  extractEvidence,
  recoverV2Draft,
} from '..'
import type {
  CognitiveStage,
  FixedFadingConfiguration,
  StageEventLog,
  StageFieldSnapshot,
  StageInteractionEvent,
  StageSupportLevels,
} from '..'
import { detectCondition } from '../../store/participantStore'
import { useAdaptiveV2Store } from '../../store/adaptiveV2Store'
import { DEFAULT_BKT_PARAMS, updateBKT } from '../../utils/bkt'

const levels = (value: 0 | 1 | 2 | 3): StageSupportLevels => ({
  understand: value,
  structure: value,
  calculate: value,
})

const stageFields: Record<CognitiveStage, StageFieldSnapshot[]> = {
  understand: [
    { fieldId: 'larger_quantity', value: '小红', source: 'child_entered', critical: true },
    { fieldId: 'multiplier', value: '2', source: 'child_entered', critical: true },
    { fieldId: 'known_amount', value: '24', source: 'child_entered', critical: true },
  ],
  structure: [
    { fieldId: 'reference_parts', value: '1', source: 'child_entered', critical: true },
    { fieldId: 'larger_parts', value: '2', source: 'child_entered', critical: true },
    { fieldId: 'combined_parts', value: '3', source: 'child_entered', critical: true },
  ],
  calculate: [
    { fieldId: 'smaller_answer', value: '8', source: 'child_entered', critical: true },
    { fieldId: 'larger_answer', value: '16', source: 'child_entered', critical: true },
    { fieldId: 'known_amount_operand', value: '24', source: 'system_prefilled', critical: false },
    { fieldId: 'parts_operand', value: '3', source: 'system_computed', critical: false },
  ],
}

function appendSuccessfulInteraction(participantId: string, problemId: string) {
  const store = useAdaptiveV2Store.getState()
  const active = store.participants[participantId]!.activeProblem!
  ;(['understand', 'structure', 'calculate'] as CognitiveStage[]).forEach((stage) => {
    const startedAt = active.logs[stage].events[0]!.timestamp
    const fields = stageFields[stage]
    const criticalCorrectness = fields.map(() => true)
    const events: StageInteractionEvent[] = [
      {
        type: 'hint_shown', eventId: `${problemId}:${stage}:hint`, problemId, stage,
        timestamp: startedAt + 1, supportLevel: 3, source: 'initial', hintText: 'full hint',
        revealedFieldIds: fields.filter((field) => field.critical).map((field) => field.fieldId),
      },
      {
        type: 'field_changed', eventId: `${problemId}:${stage}:change`, problemId, stage,
        timestamp: startedAt + 2, fieldId: fields[0]!.fieldId, previousValue: '',
        value: fields[0]!.value, source: 'child_entered', critical: true,
      },
      {
        type: 'check_submitted', eventId: `${problemId}:${stage}:check`, problemId, stage,
        timestamp: startedAt + 3, checkIndex: 1, fields,
        fieldCorrectness: criticalCorrectness,
      },
      {
        type: 'stage_completed', eventId: `${problemId}:${stage}:complete`, problemId, stage,
        timestamp: startedAt + 4, fields, fieldCorrectness: criticalCorrectness,
      },
    ]
    events.forEach((event) => useAdaptiveV2Store.getState().appendEvent(participantId, event))
  })
}

function completedLogs(level: 0 | 1 | 2 | 3): Record<CognitiveStage, StageEventLog> {
  return Object.fromEntries((['understand', 'structure', 'calculate'] as CognitiveStage[]).map((stage) => {
    let log = createStageEventLog('M001', stage)
    const fields = stageFields[stage]
    log = appendStageEvent(log, {
      type: 'stage_started', eventId: `${stage}:start`, problemId: 'M001', stage,
      timestamp: 1, baselineSupportLevel: level,
    })
    log = appendStageEvent(log, {
      type: 'field_changed', eventId: `${stage}:change`, problemId: 'M001', stage,
      timestamp: 2, fieldId: fields[0]!.fieldId, previousValue: '', value: fields[0]!.value,
      source: 'child_entered', critical: true,
    })
    log = appendStageEvent(log, {
      type: 'check_submitted', eventId: `${stage}:check`, problemId: 'M001', stage,
      timestamp: 3, checkIndex: 1, fields, fieldCorrectness: fields.map(() => true),
    })
    log = appendStageEvent(log, {
      type: 'stage_completed', eventId: `${stage}:complete`, problemId: 'M001', stage,
      timestamp: 4, fields, fieldCorrectness: fields.map(() => true),
    })
    return [stage, log]
  })) as Record<CognitiveStage, StageEventLog>
}

describe('Phase 3 real-system integration', () => {
  beforeEach(() => useAdaptiveV2Store.getState().resetForTests())

  it('routes new A–D participant prefixes to the four current conditions', () => {
    expect(['A1', 'B1', 'C1', 'D1', 'E1'].map(detectCondition)).toEqual([
      'adaptive_v2', 'fixed_fading', 'fixed', 'no_ai', 'no_ai',
    ])
  })

  it('keeps the legacy A–C BKT calculation unchanged', () => {
    const params = DEFAULT_BKT_PARAMS['倍数份数关系']!
    expect(updateBKT(0.05, true, params)).toBeCloseTo(0.5378378378, 8)
    expect(updateBKT(0.05, false, params)).toBeCloseTo(0.1049586777, 8)
  })

  it('persists raw interaction evidence, recovers a refresh draft, and ignores duplicate completion', () => {
    const store = useAdaptiveV2Store.getState()
    store.initializeParticipant('D-REFRESH', 'adaptive_v2', 101)
    store.startProblem('D-REFRESH', 'M001', 1, levels(3))
    appendSuccessfulInteraction('D-REFRESH', 'M001')

    const active = useAdaptiveV2Store.getState().participants['D-REFRESH']!.activeProblem!
    const restored = recoverV2Draft(
      JSON.parse(JSON.stringify(active.logs)),
      active.baselineSupportLevels,
    )
    expect(restored.values.step1).toEqual(['小红', '2', '24'])
    expect(restored.checkCounts).toEqual([1, 1, 1])

    const first = useAdaptiveV2Store.getState().completeProblem('D-REFRESH', [8, 16], [8, 16])!
    const duplicate = useAdaptiveV2Store.getState().completeProblem('D-REFRESH', [0, 0], [8, 16])!
    const participant = useAdaptiveV2Store.getState().participants['D-REFRESH']!
    expect(duplicate.recordId).toBe(first.recordId)
    expect(participant.records).toHaveLength(1)
    expect(first.events.calculate.events.some((event) => event.type === 'check_submitted')).toBe(true)
    expect(first.evaluations.calculate.childCompletedCriticalOperation).toBe(true)
  })

  it('does not reject reliable Calculate success because auxiliary operands are system supplied', () => {
    const evaluation = evaluateProblemEventLogs(completedLogs(2)).calculate
    expect(evaluation.childCompletedCriticalOperation).toBe(true)
    expect(extractEvidence(evaluation).evidenceType).toBe('reliable_success')
  })

  it('moves all D stages from L3 to L2 only after two valid L3 exposures', () => {
    const store = useAdaptiveV2Store.getState()
    store.initializeParticipant('D-TRACK', 'adaptive_v2', 202)
    for (let index = 1; index <= 2; index += 1) {
      const id = `M00${index}`
      useAdaptiveV2Store.getState().startProblem('D-TRACK', id, index, levels(3))
      appendSuccessfulInteraction('D-TRACK', id)
      useAdaptiveV2Store.getState().completeProblem('D-TRACK', [8, 16], [8, 16])
      if (index === 1) useAdaptiveV2Store.getState().advanceProblem('D-TRACK', 8)
    }
    const participant = useAdaptiveV2Store.getState().participants['D-TRACK']!
    expect(participant.records.map((record) => record.nextSupportLevels)).toEqual([
      levels(3), levels(2),
    ])
  })

  it('makes a frozen E trajectory depend only on its synchronized sequence', () => {
    const config: FixedFadingConfiguration = {
      configurationVersion: 'fixed_test_01', isFrozen: true,
      sequence: [
        { problemOrder: 1, supportLevel: 3 },
        { problemOrder: 2, supportLevel: 2 },
      ],
    }
    const result = completeV2Problem({
      participantId: 'E-TRACK', condition: 'fixed_fading', sessionId: 303,
      problemId: 'M001', problemOrder: 1, baselineSupportLevels: levels(3),
      logs: completedLogs(3), learnerState: createAdaptiveV2LearnerState(),
      answers: [0, 0], correctAnswers: [8, 16], fixedConfiguration: config,
    })
    expect(result.record.nextSupportLevels).toEqual(levels(2))
    expect(Object.values(result.record.decisions).every((item) => item.decision === 'fixed_schedule')).toBe(true)
  })
})
