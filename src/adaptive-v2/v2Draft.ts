import type {
  CognitiveStage,
  StageEventLog,
  StageSupportLevels,
  SupportLevel,
} from './types'

const FIELD_IDS: Record<CognitiveStage, string[]> = {
  understand: ['larger_quantity', 'multiplier', 'known_amount'],
  structure: ['reference_parts', 'larger_parts', 'combined_parts'],
  calculate: ['smaller_answer', 'larger_answer'],
}

function latestValues(log: StageEventLog): string[] {
  const values = new Map<string, string>()
  for (const event of log.events) {
    if (event.type === 'field_initialized') values.set(event.field.fieldId, event.field.value)
    if (event.type === 'field_changed') values.set(event.fieldId, event.value)
    if (event.type === 'check_submitted' || event.type === 'stage_completed') {
      event.fields.forEach((field) => values.set(field.fieldId, field.value))
    }
  }
  return FIELD_IDS[log.stage].map((fieldId) => values.get(fieldId) ?? '')
}

function checkCount(log: StageEventLog): number {
  return log.events.filter((event) => event.type === 'check_submitted').length
}

function effectiveLevel(log: StageEventLog, baseline: SupportLevel): SupportLevel {
  return Math.max(
    baseline,
    ...log.events
      .filter((event) => event.type === 'help_requested')
      .map((event) => event.type === 'help_requested' ? event.toSupportLevel : baseline),
  ) as SupportLevel
}

export function recoverV2Draft(
  logs: Record<CognitiveStage, StageEventLog>,
  baseline: StageSupportLevels,
) {
  return {
    values: {
      step1: latestValues(logs.understand),
      step2: latestValues(logs.structure),
      answers: latestValues(logs.calculate),
    },
    checkCounts: [
      checkCount(logs.understand),
      checkCount(logs.structure),
      checkCount(logs.calculate),
    ] as [number, number, number],
    effectiveSupportLevels: {
      understand: effectiveLevel(logs.understand, baseline.understand),
      structure: effectiveLevel(logs.structure, baseline.structure),
      calculate: effectiveLevel(logs.calculate, baseline.calculate),
    },
  }
}
