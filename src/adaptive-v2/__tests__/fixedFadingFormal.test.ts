import { describe, expect, it } from 'vitest'

import {
  E_FIXED_FADING_CONFIG,
  appendStageEvent,
  completeV2Problem,
  createAdaptiveV2LearnerState,
  createStageEventLog,
  supportExposureFromRecords,
} from '..'
import type {
  CognitiveStage,
  StageEventLog,
  StageFieldSnapshot,
  SupportLevel,
  V2ProblemRecord,
} from '..'

const stages: CognitiveStage[] = ['understand', 'structure', 'calculate']

const fields: Record<CognitiveStage, StageFieldSnapshot[]> = {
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
  ],
}

function interactionLog(
  problemId: string,
  stage: CognitiveStage,
  baseline: SupportLevel,
  correct: boolean,
  requestHelp: boolean,
): StageEventLog {
  let log = createStageEventLog(problemId, stage)
  let timestamp = 1
  log = appendStageEvent(log, {
    type: 'stage_started', eventId: `${problemId}:${stage}:start`, problemId, stage,
    timestamp: timestamp++, baselineSupportLevel: baseline,
  })
  if (baseline > 0) {
    log = appendStageEvent(log, {
      type: 'hint_shown', eventId: `${problemId}:${stage}:hint`, problemId, stage,
      timestamp: timestamp++, supportLevel: baseline, source: 'initial', hintText: 'fixed hint',
      revealedFieldIds: baseline === 3 ? fields[stage].filter((field) => field.critical).map((field) => field.fieldId) : [],
    })
  }
  if (requestHelp && baseline < 3) {
    log = appendStageEvent(log, {
      type: 'help_requested', eventId: `${problemId}:${stage}:help`, problemId, stage,
      timestamp: timestamp++, fromSupportLevel: baseline,
      toSupportLevel: Math.min(3, baseline + 1) as SupportLevel,
    })
  }
  log = appendStageEvent(log, {
    type: 'field_changed', eventId: `${problemId}:${stage}:change`, problemId, stage,
    timestamp: timestamp++, fieldId: fields[stage][0]!.fieldId, previousValue: '',
    value: fields[stage][0]!.value, source: 'child_entered', critical: true,
  })
  const correctness = fields[stage].map((field) => field.critical ? correct : true)
  log = appendStageEvent(log, {
    type: 'check_submitted', eventId: `${problemId}:${stage}:check`, problemId, stage,
    timestamp: timestamp++, checkIndex: 1, fields: fields[stage], fieldCorrectness: correctness,
  })
  return appendStageEvent(log, {
    type: 'stage_completed', eventId: `${problemId}:${stage}:complete`, problemId, stage,
    timestamp, fields: fields[stage], fieldCorrectness: correctness,
  })
}

describe('Formal E fixed fading sequence', () => {
  it('runs all eight problems synchronously and ignores correctness, errors, and help for scheduling', () => {
    const sequence = E_FIXED_FADING_CONFIG.sequence.map((item) => item.supportLevel)
    let learnerState = createAdaptiveV2LearnerState()
    const records: V2ProblemRecord[] = []

    sequence.forEach((baseline, index) => {
      const problemOrder = index + 1
      const problemId = `E-P${problemOrder}`
      const correct = problemOrder % 2 === 1
      const requestHelp = problemOrder >= 3
      const logs = Object.fromEntries(stages.map((stage) => [
        stage,
        interactionLog(problemId, stage, baseline, correct, requestHelp),
      ])) as Record<CognitiveStage, StageEventLog>
      const result = completeV2Problem({
        participantId: 'E-FORMAL-TEST', condition: 'fixed_fading', sessionId: 600,
        problemId, problemOrder,
        baselineSupportLevels: { understand: baseline, structure: baseline, calculate: baseline },
        logs, learnerState,
        answers: correct ? [8, 16] : [7, 15], correctAnswers: [8, 16],
        fixedConfiguration: E_FIXED_FADING_CONFIG,
      })
      learnerState = result.learnerState
      records.push(result.record)

      expect(Object.values(result.record.baselineSupportLevels)).toEqual([baseline, baseline, baseline])
      expect(Object.values(result.record.decisions).every(
        (decision) => decision.decision === 'fixed_schedule' && decision.reason === 'configured_sequence',
      )).toBe(true)
      if (problemOrder < sequence.length) {
        expect(Object.values(result.record.nextSupportLevels)).toEqual([
          sequence[index + 1], sequence[index + 1], sequence[index + 1],
        ])
      }
    })

    expect(records.map((record) => record.baselineSupportLevels.understand)).toEqual([
      3, 3, 2, 2, 1, 1, 0, 0,
    ])
    expect(learnerState.processedProblemIds).toEqual([])

    const exposure = supportExposureFromRecords(records)
    stages.forEach((stage) => {
      expect(exposure.byStage[stage].baselineLevelCounts).toEqual({ 0: 2, 1: 2, 2: 2, 3: 2 })
      expect(exposure.byStage[stage].helpRequestCount).toBe(6)
      expect(exposure.byStage[stage].effectiveLevelCounts).toEqual({ 0: 0, 1: 2, 2: 2, 3: 4 })
    })
    expect(records.some((record) =>
      record.events.calculate.events.some((event) => event.type === 'help_requested'))).toBe(true)
  })
})
