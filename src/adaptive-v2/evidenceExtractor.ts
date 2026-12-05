import type { EvidenceType, StageEvaluation, StageEvidence } from './types'

export function isInsufficientEvidence(evidenceType: EvidenceType): boolean {
  return evidenceType.startsWith('insufficient_')
}

export function extractEvidence(evaluation: StageEvaluation): StageEvidence {
  const insufficient = (
    evidenceType: Extract<EvidenceType, `insufficient_${string}`>,
    reason: string,
  ): StageEvidence => ({
    stage: evaluation.stage,
    evidenceType,
    reason,
    countsAsValidExposure: evaluation.validExposure,
    assessmentIssue: evaluation.assessmentIssue,
  })

  if (evaluation.assessmentIssue === 'system_error') {
    return insufficient('insufficient_system_error', 'system_error')
  }
  if (evaluation.assessmentIssue === 'invalid_log') {
    return insufficient('insufficient_invalid_log', 'invalid_interaction_log')
  }
  if (evaluation.assessmentIssue === 'correctness_unknown' || evaluation.finalAnswerCorrect == null) {
    return insufficient('insufficient_correctness_unknown', 'correctness_unknown')
  }
  if (evaluation.assessmentIssue === 'low_confidence') {
    return insufficient('insufficient_low_confidence', 'low_assessment_confidence')
  }

  if (evaluation.finalAnswerCorrect) {
    if (evaluation.selfCorrected === true && evaluation.helpRequestCount === 0) {
      return {
        stage: evaluation.stage,
        evidenceType: 'weak_completion',
        reason: 'self_corrected_without_persistent_difficulty',
        countsAsValidExposure: evaluation.validExposure,
        assessmentIssue: evaluation.assessmentIssue,
      }
    }
    if (
      evaluation.baselineSupportLevel === 3 ||
      evaluation.helpRequestCount > 0 ||
      evaluation.maxEffectiveSupportLevel > evaluation.baselineSupportLevel ||
      evaluation.directAnswerProvided ||
      evaluation.childCompletedCriticalOperation !== true
    ) {
      return {
        stage: evaluation.stage,
        evidenceType: 'assisted_success',
        reason: evaluation.baselineSupportLevel === 3
          ? 'full_support_exposure_not_reliable_success'
          : 'success_after_or_during_assistance',
        countsAsValidExposure: evaluation.validExposure,
        assessmentIssue: evaluation.assessmentIssue,
      }
    }
    return {
      stage: evaluation.stage,
      evidenceType: 'reliable_success',
      reason: 'correct_child_completed_operation_without_extra_help',
      countsAsValidExposure: evaluation.validExposure,
      assessmentIssue: evaluation.assessmentIssue,
    }
  }

  if (evaluation.errorOrigin === 'upstream') {
    return insufficient('insufficient_upstream_interference', 'upstream_error_interference')
  }
  if (evaluation.errorOrigin === 'unknown' ||
    evaluation.assessmentIssue === 'upstream_attribution_unknown') {
    return insufficient('insufficient_upstream_attribution', 'upstream_attribution_unknown')
  }
  if (evaluation.selfCorrected === true) {
    return {
      stage: evaluation.stage,
      evidenceType: 'weak_completion',
      reason: 'self_corrected_without_persistent_difficulty',
      countsAsValidExposure: evaluation.validExposure,
      assessmentIssue: evaluation.assessmentIssue,
    }
  }
  if (evaluation.errorOrigin === 'local') {
    return {
      stage: evaluation.stage,
      evidenceType: 'reliable_difficulty',
      reason: evaluation.errorType ?? 'local_stage_error',
      countsAsValidExposure: evaluation.validExposure,
      assessmentIssue: evaluation.assessmentIssue,
    }
  }
  return insufficient('insufficient_upstream_attribution', 'unclassified_error_origin')
}
