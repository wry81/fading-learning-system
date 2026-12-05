import { describe, expect, it } from 'vitest'

import {
  appendStageEvent,
  createStageEventLog,
  evaluateProblemEventLogs,
  evaluateStage,
  extractEvidence,
  stageEventLogToObservation,
  summarizeStageEventLog,
  updateStageSupport,
} from '..'
import type {
  CognitiveStage,
  FieldProvenance,
  StageEventLog,
  StageFieldSnapshot,
  StageInteractionEvent,
  StageLearningState,
  SupportLevel,
  UpstreamAttributionEvidence,
} from '..'

let eventCounter = 0

type EventInput = StageInteractionEvent extends infer Event
  ? Event extends StageInteractionEvent
    ? Omit<Event, 'eventId' | 'problemId'> & { problemId?: string }
    : never
  : never

function event(value: EventInput): StageInteractionEvent {
  eventCounter += 1
  return {
    ...value,
    eventId: `event-${eventCounter}`,
    problemId: value.problemId ?? 'M001',
  } as StageInteractionEvent
}

function fields(
  ids: string[],
  values: string[],
  sources: FieldProvenance[] = ids.map(() => 'child_entered'),
): StageFieldSnapshot[] {
  return ids.map((fieldId, index) => ({
    fieldId,
    value: values[index] ?? '',
    source: sources[index] ?? 'not_observed',
    critical: true,
  }))
}

function completedLog(
  stage: CognitiveStage,
  level: SupportLevel,
  correctness: boolean[],
  options: {
    hintLevel?: SupportLevel
    revealedFieldIds?: string[]
    help?: boolean
    fieldSources?: FieldProvenance[]
    fieldIds?: string[]
  } = {},
): StageEventLog {
  const fieldIds = options.fieldIds ?? ['field_1', 'field_2', 'field_3']
  let log = createStageEventLog('M001', stage)
  log = appendStageEvent(log, event({
    type: 'stage_started', stage, timestamp: 1, baselineSupportLevel: level,
  }))
  if (options.hintLevel != null) {
    log = appendStageEvent(log, event({
      type: 'hint_shown', stage, timestamp: 2, supportLevel: options.hintLevel,
      source: 'initial', hintText: 'hint', revealedFieldIds: options.revealedFieldIds ?? [],
    }))
  }
  log = appendStageEvent(log, event({
    type: 'field_changed', stage, timestamp: 3, fieldId: fieldIds[0]!,
    previousValue: '', value: '1', source: 'child_entered', critical: true,
  }))
  if (options.help) {
    log = appendStageEvent(log, event({
      type: 'help_requested', stage, timestamp: 4,
      fromSupportLevel: level, toSupportLevel: Math.min(3, level + 1) as SupportLevel,
    }))
  }
  const snapshots = fields(fieldIds, fieldIds.map((_, index) => String(index + 1)), options.fieldSources)
  log = appendStageEvent(log, event({
    type: 'check_submitted', stage, timestamp: 5, checkIndex: 1,
    fields: snapshots, fieldCorrectness: correctness,
  }))
  return appendStageEvent(log, event({
    type: 'stage_completed', stage, timestamp: 6,
    fields: snapshots, fieldCorrectness: correctness,
  }))
}

function stateAt(level: SupportLevel, successes = 0, difficulties = 0): StageLearningState {
  return {
    baselineSupportLevel: level,
    consecutiveSuccesses: successes,
    consecutiveDifficulties: difficulties,
    validExposureCountAtLevel: 0,
    l3ExplorationStatus: 'unexplored',
    consecutiveUnevaluable: 0,
    dataQualityWarning: null,
    lastDecision: null,
    lastDecisionReason: null,
    evidenceHistory: [],
  }
}

describe('D/E stage event evidence logging', () => {
  it('records every Check snapshot and the modification process', () => {
    let log = createStageEventLog('M001', 'understand')
    log = appendStageEvent(log, event({
      type: 'stage_started', stage: 'understand', timestamp: 1, baselineSupportLevel: 2,
    }))
    log = appendStageEvent(log, event({
      type: 'field_changed', stage: 'understand', timestamp: 2,
      fieldId: 'multiplier', previousValue: '', value: '2', source: 'child_entered', critical: true,
    }))
    log = appendStageEvent(log, event({
      type: 'check_submitted', stage: 'understand', timestamp: 3, checkIndex: 1,
      fields: fields(['multiplier'], ['2']), fieldCorrectness: [false],
    }))
    log = appendStageEvent(log, event({
      type: 'field_changed', stage: 'understand', timestamp: 4,
      fieldId: 'multiplier', previousValue: '2', value: '3', source: 'child_entered', critical: true,
    }))
    log = appendStageEvent(log, event({
      type: 'check_submitted', stage: 'understand', timestamp: 5, checkIndex: 2,
      fields: fields(['multiplier'], ['3']), fieldCorrectness: [true],
    }))
    log = appendStageEvent(log, event({
      type: 'stage_completed', stage: 'understand', timestamp: 6,
      fields: fields(['multiplier'], ['3']), fieldCorrectness: [true],
    }))

    const summary = summarizeStageEventLog(log)
    expect(summary.firstResponse).toMatchObject({ fieldId: 'multiplier', value: '2' })
    expect(summary.modifications.map((item) => item.value)).toEqual(['2', '3'])
    expect(summary.checkSnapshots.map((item) => item.fieldCorrectness)).toEqual([[false], [true]])
    expect(summary.logValid).toBe(true)
  })

  it('records hint and help timing and detects whether response preceded the hint', () => {
    const log = completedLog('structure', 1, [true, true, true], {
      hintLevel: 1,
      help: true,
      fieldIds: ['reference_parts', 'larger_parts', 'combined_parts'],
    })
    const observation = stageEventLogToObservation(log)
    const summary = summarizeStageEventLog(log)
    expect(summary.hintsShown[0]?.timestamp).toBe(2)
    expect(summary.helpRequests[0]?.timestamp).toBe(4)
    expect(observation.responseBeforeHint).toBe(false)
    expect(observation.helpRequestCount).toBe(1)
    expect(observation.maxEffectiveSupportLevel).toBe(2)
  })

  it('preserves all four required field sources', () => {
    const sources: FieldProvenance[] = [
      'child_entered', 'system_prefilled', 'ai_provided', 'system_computed',
    ]
    const log = completedLog('calculate', 2, [true, true, true, true], {
      fieldIds: ['a', 'b', 'c', 'd'],
      fieldSources: sources,
    })
    expect(stageEventLogToObservation(log).fieldProvenance).toEqual(sources)
  })

  it('counts L3 only when L3 support was displayed and interaction completed', () => {
    const valid = completedLog('understand', 3, [true, true, true], {
      hintLevel: 3,
      revealedFieldIds: ['larger_quantity'],
      fieldIds: ['larger_quantity', 'multiplier', 'known_amount'],
    })
    const missingDisplay = completedLog('understand', 3, [true, true, true], {
      fieldIds: ['larger_quantity', 'multiplier', 'known_amount'],
    })
    const validEvaluation = evaluateStage(stageEventLogToObservation(valid))
    expect(validEvaluation.validExposure).toBe(true)
    expect(extractEvidence(validEvaluation)).toMatchObject({
      evidenceType: 'assisted_success',
      countsAsValidExposure: true,
      reason: 'full_support_exposure_not_reliable_success',
    })
    expect(evaluateStage(stageEventLogToObservation(missingDisplay)).validExposure).toBe(false)
  })

  it('uses L3 valid exposure for exploration without calling it reliable success', () => {
    const log = completedLog('understand', 3, [true, true, true], {
      hintLevel: 3,
      revealedFieldIds: ['larger_quantity'],
      fieldIds: ['larger_quantity', 'multiplier', 'known_amount'],
    })
    const evaluated = evaluateStage(stageEventLogToObservation(log))
    const result = updateStageSupport(
      'M002',
      { ...stateAt(3), validExposureCountAtLevel: 1 },
      evaluated,
    )
    expect(result.decision).toMatchObject({
      evidenceType: 'assisted_success',
      decision: 'fade',
      reason: 'exploratory_fading',
    })
  })

  it('clears both streaks for assisted success', () => {
    const result = updateStageSupport('M001', stateAt(1, 1, 1), {
      ...evaluateStage(stageEventLogToObservation(completedLog('structure', 1, [true, true, true], {
        help: true,
        fieldIds: ['reference_parts', 'larger_parts', 'combined_parts'],
      }))),
      maxEffectiveSupportLevel: 2,
      helpRequestCount: 1,
    })
    expect(result.decision.evidenceType).toBe('assisted_success')
    expect(result.state.consecutiveSuccesses).toBe(0)
    expect(result.state.consecutiveDifficulties).toBe(0)
  })

  it('marks downstream attribution unknown without a deterministic causal rule', () => {
    const logs = {
      understand: completedLog('understand', 2, [false, true, true], {
        fieldIds: ['larger_quantity', 'multiplier', 'known_amount'],
      }),
      structure: completedLog('structure', 2, [false, true, true], {
        fieldIds: ['reference_parts', 'larger_parts', 'combined_parts'],
      }),
      calculate: completedLog('calculate', 2, [false, false], {
        fieldIds: ['smaller_answer', 'larger_answer'],
      }),
    }
    const result = evaluateProblemEventLogs(logs)
    expect(result.structure.errorOrigin).toBe('unknown')
    expect(result.calculate.errorOrigin).toBe('unknown')
  })

  it('accepts upstream attribution only with an explicit deterministic rule id', () => {
    const logs = {
      understand: completedLog('understand', 2, [false, true, true], {
        fieldIds: ['larger_quantity', 'multiplier', 'known_amount'],
      }),
      structure: completedLog('structure', 2, [false, true, true], {
        fieldIds: ['reference_parts', 'larger_parts', 'combined_parts'],
      }),
      calculate: completedLog('calculate', 2, [false, false], {
        fieldIds: ['smaller_answer', 'larger_answer'],
      }),
    }
    const attributions: UpstreamAttributionEvidence[] = [
      {
        sourceStage: 'understand', targetStage: 'structure', impact: 'caused',
        ruleId: 'structure_followed_incorrect_reference_v1',
      },
      {
        sourceStage: 'structure', targetStage: 'calculate', impact: 'caused',
        ruleId: 'calculation_used_incorrect_structure_v1',
      },
    ]
    const result = evaluateProblemEventLogs(logs, attributions)
    expect(result.structure.errorOrigin).toBe('upstream')
    expect(result.calculate.errorOrigin).toBe('upstream')
  })

  it('leaves non-deterministic Calculate error types unknown', () => {
    const log = completedLog('calculate', 1, [false, true], {
      fieldIds: ['smaller_answer', 'larger_answer'],
    })
    const result = evaluateStage(stageEventLogToObservation(log))
    expect(result.errorType).toBe('unknown')
  })

  it('does not guess an error type for a wrong but non-empty known amount', () => {
    const log = completedLog('understand', 1, [true, true, false], {
      fieldIds: ['larger_quantity', 'multiplier', 'known_amount'],
    })
    const result = evaluateStage(stageEventLogToObservation(log))
    expect(result.errorType).toBe('unknown')
  })

  it('invalidates incomplete or internally inconsistent event logs', () => {
    let log = createStageEventLog('M001', 'understand')
    log = appendStageEvent(log, event({
      type: 'stage_started', stage: 'understand', timestamp: 1, baselineSupportLevel: 3,
    }))
    const summary = summarizeStageEventLog(log)
    expect(summary.logValid).toBe(false)
    expect(stageEventLogToObservation(log).validExposure).toBe(false)
  })
})
