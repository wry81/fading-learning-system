import type {
  ErrorOrigin,
  RawStageObservation,
  StageErrorType,
  StageEvaluation,
} from './types'

function allCorrect(values: Array<boolean | null> | null): boolean | null {
  if (!values?.length || values.some((value) => value == null)) return null
  return values.every(Boolean)
}

function inferErrorType(
  deterministicErrorType: StageErrorType | null,
  finalCorrect: boolean | null,
  submitted: boolean,
): StageErrorType | null {
  if (!submitted) return 'unknown'
  if (finalCorrect === true) return null
  return deterministicErrorType ?? 'unknown'
}

function determineErrorOrigin(
  observation: RawStageObservation,
  finalCorrect: boolean | null,
): ErrorOrigin {
  if (finalCorrect === true) return 'none'
  if (finalCorrect == null) return 'unknown'
  if (observation.stage === 'understand') return 'local'
  if (observation.upstreamErrorImpact === 'caused') return 'upstream'
  if (observation.upstreamErrorImpact === 'not_caused') return 'local'
  return 'unknown'
}

function determineChildCompletion(observation: RawStageObservation): boolean | null {
  if (!observation.finalResponseSubmitted || !observation.fieldProvenance?.length) return null
  const criticalSources = observation.fieldProvenance.filter(
    (_, index) => observation.criticalFieldMask?.[index] !== false,
  )
  if (!criticalSources.length || criticalSources.some((source) => source === 'not_observed')) return null
  return criticalSources.every((source) => source === 'child_entered')
}

function determineSelfCorrection(observation: RawStageObservation): boolean | null {
  if (!observation.attempts?.length) return null
  const first = allCorrect(observation.attempts[0]!.fieldCorrectness)
  const finalAttempt = allCorrect(observation.attempts.at(-1)!.fieldCorrectness)
  if (first == null || finalAttempt == null) return null
  return first === false && finalAttempt === true
}

export function evaluateStage(observation: RawStageObservation): StageEvaluation {
  const finalCorrect = observation.finalResponseSubmitted
    ? allCorrect(observation.finalFieldCorrectness)
    : null
  const firstAttemptCorrect = observation.attempts?.length
    ? allCorrect(observation.attempts[0]!.fieldCorrectness)
    : null

  let evaluationStatus: StageEvaluation['evaluationStatus'] = 'valid'
  let assessmentIssue: StageEvaluation['assessmentIssue'] = null
  if (observation.systemError) {
    evaluationStatus = 'system_error'
    assessmentIssue = 'system_error'
  } else if (!observation.logValid) {
    evaluationStatus = 'ambiguous'
    assessmentIssue = 'invalid_log'
  }
  else if (
    !observation.reachedStage ||
    finalCorrect == null
  ) {
    evaluationStatus = 'ambiguous'
    assessmentIssue = 'correctness_unknown'
  } else if (observation.assessmentConfidence === 'low') {
    evaluationStatus = 'ambiguous'
    assessmentIssue = 'low_confidence'
  } else if (finalCorrect === false && observation.stage !== 'understand' &&
    observation.upstreamErrorImpact === 'unknown') {
    assessmentIssue = 'upstream_attribution_unknown'
  } else if (finalCorrect === false && (observation.deterministicErrorType == null ||
    observation.deterministicErrorType === 'unknown')) {
    assessmentIssue = 'error_type_unknown'
  }

  return {
    stage: observation.stage,
    firstAttemptCorrect,
    finalAnswerCorrect: finalCorrect,
    errorType: inferErrorType(
      observation.deterministicErrorType,
      finalCorrect,
      observation.finalResponseSubmitted,
    ),
    errorOrigin: determineErrorOrigin(observation, finalCorrect),
    baselineSupportLevel: observation.baselineSupportLevel,
    maxEffectiveSupportLevel: observation.maxEffectiveSupportLevel,
    helpRequestCount: observation.helpRequestCount,
    selfCorrected: determineSelfCorrection(observation),
    responseBeforeHint: observation.responseBeforeHint,
    childCompletedCriticalOperation: determineChildCompletion(observation),
    directAnswerProvided: observation.directAnswerProvided,
    assessmentConfidence: observation.assessmentConfidence,
    evaluationStatus,
    assessmentIssue,
    validExposure: observation.validExposure,
  }
}
