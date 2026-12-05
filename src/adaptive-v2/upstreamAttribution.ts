import type {
  CognitiveStage,
  StageEventLog,
  UpstreamAttributionEvidence,
} from './types'

function completion(log: StageEventLog) {
  return log.events.findLast((event) => event.type === 'stage_completed')
}

function criticalCorrect(log: StageEventLog): boolean | null {
  const event = completion(log)
  if (event?.type !== 'stage_completed') return null
  const values = event.fieldCorrectness.filter((_, index) => event.fields[index]?.critical !== false)
  if (!values.length || values.some((value) => value == null)) return null
  return values.every(Boolean)
}

function fieldValue(log: StageEventLog, fieldId: string): string | null {
  const event = completion(log)
  if (event?.type !== 'stage_completed') return null
  return event.fields.find((field) => field.fieldId === fieldId)?.value.trim() ?? null
}

function relation(
  sourceStage: 'understand' | 'structure',
  targetStage: 'structure' | 'calculate',
  impact: UpstreamAttributionEvidence['impact'],
  ruleId: string | null,
): UpstreamAttributionEvidence {
  return { sourceStage, targetStage, impact, ruleId }
}

/** Conservative deterministic attribution only; unknown is retained when no rule proves propagation. */
export function deriveDeterministicAttributions(
  logs: Record<CognitiveStage, StageEventLog>,
): UpstreamAttributionEvidence[] {
  const understandCorrect = criticalCorrect(logs.understand)
  const structureCorrect = criticalCorrect(logs.structure)
  const calculateCorrect = criticalCorrect(logs.calculate)

  let understandToStructure: UpstreamAttributionEvidence
  if (understandCorrect === true) {
    understandToStructure = relation('understand', 'structure', 'not_caused', 'upstream_understand_correct_v1')
  } else if (understandCorrect === false && structureCorrect === true) {
    understandToStructure = relation('understand', 'structure', 'not_caused', 'structure_correct_despite_understand_error_v1')
  } else if (
    understandCorrect === false &&
    structureCorrect === false &&
    fieldValue(logs.understand, 'multiplier') !== '' &&
    fieldValue(logs.understand, 'multiplier') === fieldValue(logs.structure, 'larger_parts')
  ) {
    understandToStructure = relation('understand', 'structure', 'caused', 'incorrect_multiplier_copied_to_larger_parts_v1')
  } else {
    understandToStructure = relation('understand', 'structure', 'unknown', null)
  }

  let structureToCalculate: UpstreamAttributionEvidence
  if (structureCorrect === true) {
    structureToCalculate = relation('structure', 'calculate', 'not_caused', 'upstream_structure_correct_v1')
  } else if (structureCorrect === false && calculateCorrect === true) {
    structureToCalculate = relation('structure', 'calculate', 'not_caused', 'calculate_correct_despite_structure_error_v1')
  } else if (
    structureCorrect === false &&
    calculateCorrect === false &&
    fieldValue(logs.structure, 'combined_parts') !== '' &&
    fieldValue(logs.structure, 'combined_parts') === fieldValue(logs.calculate, 'parts_operand')
  ) {
    structureToCalculate = relation('structure', 'calculate', 'caused', 'incorrect_combined_parts_used_in_calculation_v1')
  } else {
    structureToCalculate = relation('structure', 'calculate', 'unknown', null)
  }

  return [understandToStructure, structureToCalculate]
}
