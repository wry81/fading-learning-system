import type {
  CognitiveStage,
  FieldModificationRecord,
  StageEventLog,
  StageFieldSnapshot,
  StageInteractionEvent,
  StageInteractionSummary,
} from './types'

export function createStageEventLog(problemId: string, stage: CognitiveStage): StageEventLog {
  return { problemId, stage, events: [] }
}

export function appendStageEvent(
  log: StageEventLog,
  event: StageInteractionEvent,
): StageEventLog {
  if (event.problemId !== log.problemId || event.stage !== log.stage) {
    throw new Error('Stage event identity does not match its log.')
  }
  const previous = log.events.at(-1)
  if (previous && event.timestamp < previous.timestamp) {
    throw new Error('Stage events must be appended in timestamp order.')
  }
  if (log.events.some((item) => item.eventId === event.eventId)) {
    return log
  }
  return { ...log, events: [...log.events, event] }
}

function firstChildResponse(events: StageInteractionEvent[]): {
  timestamp: number
  field: StageFieldSnapshot
} | null {
  for (const event of events) {
    if (event.type !== 'field_changed' || event.source !== 'child_entered') continue
    if (!event.value.trim()) continue
    return {
      timestamp: event.timestamp,
      field: {
        fieldId: event.fieldId,
        value: event.value,
        source: event.source,
        critical: event.critical,
      },
    }
  }
  return null
}

export function summarizeStageEventLog(log: StageEventLog): StageInteractionSummary {
  const validationErrors: string[] = []
  const starts = log.events.filter((event) => event.type === 'stage_started')
  const completions = log.events.filter((event) => event.type === 'stage_completed')
  if (starts.length !== 1) validationErrors.push('expected_exactly_one_stage_started')
  if (completions.length !== 1) validationErrors.push('expected_exactly_one_stage_completed')

  for (let index = 1; index < log.events.length; index += 1) {
    if (log.events[index]!.timestamp < log.events[index - 1]!.timestamp) {
      validationErrors.push('timestamps_out_of_order')
      break
    }
  }

  const checks = log.events.filter(
    (event): event is Extract<StageInteractionEvent, { type: 'check_submitted' }> =>
      event.type === 'check_submitted',
  )
  checks.forEach((event, index) => {
    if (event.checkIndex !== index + 1) validationErrors.push('check_indexes_not_sequential')
    if (event.fields.length !== event.fieldCorrectness.length) {
      validationErrors.push('check_field_correctness_length_mismatch')
    }
  })

  const completion = completions[0]
  if (completion?.type === 'stage_completed' && completion.fields.length !== completion.fieldCorrectness.length) {
    validationErrors.push('completion_field_correctness_length_mismatch')
  }

  const firstResponse = firstChildResponse(log.events)
  const modifications: FieldModificationRecord[] = log.events
    .filter((event): event is Extract<StageInteractionEvent, { type: 'field_changed' }> =>
      event.type === 'field_changed')
    .map((event) => ({
      fieldId: event.fieldId,
      previousValue: event.previousValue,
      value: event.value,
      source: event.source,
      timestamp: event.timestamp,
    }))

  return {
    problemId: log.problemId,
    stage: log.stage,
    firstResponseAt: firstResponse?.timestamp ?? null,
    firstResponse: firstResponse?.field ?? null,
    modifications,
    checkSnapshots: checks,
    hintsShown: log.events.filter(
      (event): event is Extract<StageInteractionEvent, { type: 'hint_shown' }> =>
        event.type === 'hint_shown',
    ),
    helpRequests: log.events.filter(
      (event): event is Extract<StageInteractionEvent, { type: 'help_requested' }> =>
        event.type === 'help_requested',
    ),
    completedAt: completion?.timestamp ?? null,
    logValid: validationErrors.length === 0,
    validationErrors,
  }
}
