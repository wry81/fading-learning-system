import { summarizeStageEventLog } from './stageEventLog'
import { evaluateStage } from './stageEvaluator'
import type {
  AssessmentConfidence,
  CognitiveStage,
  RawStageObservation,
  StageErrorType,
  StageEvaluation,
  StageEvaluations,
  StageEventLog,
  UpstreamAttributionEvidence,
  UpstreamErrorImpact,
} from './types'

const reliableErrorType = (
  log: StageEventLog,
  finalCorrectness: Array<boolean | null> | null,
): StageErrorType | null => {
  if (!finalCorrectness?.some((value) => value === false)) return null
  const completion = log.events.find((event) => event.type === 'stage_completed')
  if (completion?.type !== 'stage_completed') return null
  const wrongIds = completion.fields
    .filter((field, index) => field.critical && finalCorrectness[index] === false)
    .map((field) => field.fieldId)

  if (log.stage === 'understand') {
    if (wrongIds.some((id) => id === 'larger_quantity' || id === 'multiplier')) {
      return 'incorrect_quantity_relation'
    }
    const knownAmount = completion.fields.find((field) => field.fieldId === 'known_amount')
    if (wrongIds.includes('known_amount') && !knownAmount?.value.trim()) return 'missing_information'
  }
  if (log.stage === 'structure') {
    if (wrongIds.includes('reference_parts')) return 'incorrect_reference_quantity'
    if (wrongIds.includes('larger_parts')) return 'incorrect_part_representation'
    if (wrongIds.includes('combined_parts')) return 'incorrect_mathematical_structure'
  }
  // A wrong calculation result alone cannot distinguish arithmetic, sequence,
  // or target errors without additional deterministic facts.
  return 'unknown'
}

function upstreamImpact(
  stage: CognitiveStage,
  upstream: StageEvaluation | null,
  attribution: UpstreamAttributionEvidence | null,
): UpstreamErrorImpact {
  if (stage === 'understand') return 'not_applicable'
  if (upstream?.finalAnswerCorrect === true) return 'not_caused'
  if (upstream?.finalAnswerCorrect !== false) return 'unknown'
  if (!attribution || attribution.impact === 'unknown' || !attribution.ruleId) return 'unknown'
  return attribution.impact
}

export function stageEventLogToObservation(
  log: StageEventLog,
  upstream: StageEvaluation | null = null,
  attribution: UpstreamAttributionEvidence | null = null,
  assessmentConfidence: AssessmentConfidence = 'high',
): RawStageObservation {
  const summary = summarizeStageEventLog(log)
  const start = log.events.find((event) => event.type === 'stage_started')
  const completion = log.events.find((event) => event.type === 'stage_completed')
  const hints = summary.hintsShown
  const firstHintAt = hints.at(0)?.timestamp ?? null
  const baselineSupportLevel = start?.type === 'stage_started' ? start.baselineSupportLevel : 3
  const maxEffectiveSupportLevel = Math.max(
    baselineSupportLevel,
    ...hints.map((event) => event.supportLevel),
    ...summary.helpRequests.map((event) => event.toSupportLevel),
  ) as RawStageObservation['maxEffectiveSupportLevel']
  const finalFields = completion?.type === 'stage_completed' ? completion.fields : null
  const finalCorrectness = completion?.type === 'stage_completed'
    ? completion.fieldCorrectness.filter((_, index) => completion.fields[index]?.critical !== false)
    : null
  const criticalFinalFields = finalFields?.filter((field) => field.critical) ?? null
  const completedInteraction = completion?.type === 'stage_completed' && (
    summary.firstResponseAt != null || summary.checkSnapshots.length > 0
  )
  const l3Displayed = hints.some((event) => event.supportLevel === 3)
  const validExposure = summary.logValid && completedInteraction && (
    baselineSupportLevel !== 3 || l3Displayed
  )

  return {
    stage: log.stage,
    baselineSupportLevel,
    maxEffectiveSupportLevel,
    helpRequestCount: summary.helpRequests.length,
    reachedStage: start?.type === 'stage_started',
    finalResponseSubmitted: completion?.type === 'stage_completed',
    finalFieldCorrectness: finalCorrectness,
    fieldProvenance: finalFields?.map((field) => field.source) ?? null,
    criticalFieldMask: finalFields?.map((field) => field.critical) ?? null,
    attempts: summary.checkSnapshots.length
      ? summary.checkSnapshots.map((event) => ({
          timestamp: event.timestamp,
          fieldCorrectness: event.fieldCorrectness.filter(
            (_, index) => event.fields[index]?.critical !== false,
          ),
          occurredAfterHint: firstHintAt == null ? false : event.timestamp >= firstHintAt,
        }))
      : null,
    responseBeforeHint: summary.firstResponseAt == null
      ? null
      : firstHintAt == null || summary.firstResponseAt < firstHintAt,
    directAnswerProvided: hints.some((event) => event.revealedFieldIds.length > 0) ||
      Boolean(criticalFinalFields?.some((field) => field.source === 'ai_provided')),
    upstreamErrorImpact: upstreamImpact(log.stage, upstream, attribution),
    assessmentConfidence,
    systemError: log.events.some((event) => event.type === 'system_error'),
    logValid: summary.logValid,
    deterministicErrorType: reliableErrorType(
      log,
      completion?.type === 'stage_completed' ? completion.fieldCorrectness : null,
    ),
    validExposure,
  }
}

export function evaluateProblemEventLogs(
  logs: Record<CognitiveStage, StageEventLog>,
  attributions: UpstreamAttributionEvidence[] = [],
): StageEvaluations {
  const understand = evaluateStage(stageEventLogToObservation(logs.understand))
  const structureAttribution = attributions.find((item) =>
    item.sourceStage === 'understand' && item.targetStage === 'structure') ?? null
  const structure = evaluateStage(stageEventLogToObservation(
    logs.structure,
    understand,
    structureAttribution,
  ))
  const calculateAttribution = attributions.find((item) =>
    item.sourceStage === 'structure' && item.targetStage === 'calculate') ?? null
  const calculate = evaluateStage(stageEventLogToObservation(
    logs.calculate,
    structure,
    calculateAttribution,
  ))
  return { understand, structure, calculate }
}
