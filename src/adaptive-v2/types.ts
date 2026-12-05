export type CognitiveStage = 'understand' | 'structure' | 'calculate'

export type SupportLevel = 0 | 1 | 2 | 3

export type AdaptiveV2Condition = 'adaptive_v2' | 'fixed_fading'

export type StageErrorType =
  | 'missing_information'
  | 'incorrect_quantity_relation'
  | 'incorrect_problem_goal'
  | 'other_understanding_error'
  | 'incorrect_reference_quantity'
  | 'incorrect_part_representation'
  | 'incorrect_operation_selection'
  | 'incorrect_mathematical_structure'
  | 'other_structure_error'
  | 'arithmetic_error'
  | 'incorrect_calculation_sequence'
  | 'incorrect_target_quantity'
  | 'other_calculation_error'
  | 'unknown'

export type ErrorOrigin = 'local' | 'upstream' | 'unknown' | 'none'
export type AssessmentConfidence = 'high' | 'medium' | 'low'
export type EvaluationStatus = 'valid' | 'ambiguous' | 'system_error'

export type EvidenceType =
  | 'reliable_success'
  | 'reliable_difficulty'
  | 'assisted_success'
  | 'weak_completion'
  | 'insufficient_evidence'
  | 'insufficient_correctness_unknown'
  | 'insufficient_upstream_attribution'
  | 'insufficient_upstream_interference'
  | 'insufficient_invalid_log'
  | 'insufficient_low_confidence'
  | 'insufficient_system_error'

export type EvidenceAssessmentIssue =
  | 'error_type_unknown'
  | 'correctness_unknown'
  | 'upstream_attribution_unknown'
  | 'invalid_log'
  | 'low_confidence'
  | 'system_error'
  | null

export type L3ExplorationStatus = 'unexplored' | 'succeeded' | 'failed'

export type FieldProvenance =
  | 'child_entered'
  | 'system_prefilled'
  | 'ai_provided'
  | 'system_computed'
  | 'not_observed'

export type UpstreamErrorImpact =
  | 'caused'
  | 'not_caused'
  | 'unknown'
  | 'not_applicable'

export interface StageAttemptSnapshot {
  timestamp: number
  fieldCorrectness: Array<boolean | null>
  occurredAfterHint: boolean | null
}

/**
 * Raw interaction facts available to the evaluator. Unknown facts stay null;
 * callers must not infer missing attempts or hint ordering.
 */
export interface RawStageObservation {
  stage: CognitiveStage
  baselineSupportLevel: SupportLevel
  maxEffectiveSupportLevel: SupportLevel
  helpRequestCount: number
  reachedStage: boolean
  finalResponseSubmitted: boolean
  finalFieldCorrectness: Array<boolean | null> | null
  fieldProvenance: FieldProvenance[] | null
  criticalFieldMask: boolean[] | null
  attempts: StageAttemptSnapshot[] | null
  responseBeforeHint: boolean | null
  directAnswerProvided: boolean
  upstreamErrorImpact: UpstreamErrorImpact
  assessmentConfidence: AssessmentConfidence
  systemError: boolean
  logValid: boolean
  deterministicErrorType: StageErrorType | null
  /** True only when this level's required support and interaction were observed in a valid log. */
  validExposure: boolean
}

export interface StageEvaluation {
  stage: CognitiveStage
  firstAttemptCorrect: boolean | null
  finalAnswerCorrect: boolean | null
  errorType: StageErrorType | null
  errorOrigin: ErrorOrigin
  baselineSupportLevel: SupportLevel
  maxEffectiveSupportLevel: SupportLevel
  helpRequestCount: number
  selfCorrected: boolean | null
  responseBeforeHint: boolean | null
  childCompletedCriticalOperation: boolean | null
  directAnswerProvided: boolean
  assessmentConfidence: AssessmentConfidence
  evaluationStatus: EvaluationStatus
  assessmentIssue: EvidenceAssessmentIssue
  validExposure: boolean
}

export interface StageEvidence {
  stage: CognitiveStage
  evidenceType: EvidenceType
  reason: string
  countsAsValidExposure: boolean
  assessmentIssue: EvidenceAssessmentIssue
}

export interface StageEvidenceHistoryEntry {
  problemId: string
  supportLevel: SupportLevel
  evidenceType: EvidenceType
}

export interface StageLearningState {
  baselineSupportLevel: SupportLevel
  consecutiveSuccesses: number
  consecutiveDifficulties: number
  validExposureCountAtLevel: number
  l3ExplorationStatus: L3ExplorationStatus
  consecutiveUnevaluable: number
  dataQualityWarning: string | null
  lastDecision: 'fade' | 'maintain' | 'restore' | null
  lastDecisionReason: string | null
  evidenceHistory: StageEvidenceHistoryEntry[]
}

export type StageLearningStates = Record<CognitiveStage, StageLearningState>
export type StageSupportLevels = Record<CognitiveStage, SupportLevel>
export type StageEvaluations = Record<CognitiveStage, StageEvaluation>

export interface AdaptiveV2LearnerState {
  stages: StageLearningStates
  processedProblemIds: string[]
}

export interface StageDecision {
  decisionId: string
  problemId: string
  stage: CognitiveStage
  previousSupportLevel: SupportLevel
  nextSupportLevel: SupportLevel
  evidenceType: EvidenceType
  consecutiveSuccesses: number
  consecutiveDifficulties: number
  l3ExplorationStatus: L3ExplorationStatus
  consecutiveUnevaluable: number
  counterInterruption: {
    reason: EvidenceType
    previousConsecutiveSuccesses: number
    previousConsecutiveDifficulties: number
  } | null
  dataQualityWarning: string | null
  decision: 'fade' | 'maintain' | 'restore' | 'fixed_schedule'
  reason: string
  algorithmVersion: string
  configurationVersion: string
}

export interface ProblemDecisionResult {
  state: AdaptiveV2LearnerState
  decisions: Record<CognitiveStage, StageDecision>
  duplicateCompletionIgnored: boolean
}

export interface FixedFadingSequenceEntry {
  problemOrder: number
  /** One configured level is expanded to all three stages, enforcing synchrony. */
  supportLevel: SupportLevel
}

export interface FixedFadingConfiguration {
  configurationVersion: string
  isFrozen: boolean
  sequence: FixedFadingSequenceEntry[]
}

export type StageEventSource = 'initial' | 'help_request' | 'check_feedback'

export interface StageFieldSnapshot {
  fieldId: string
  value: string
  source: FieldProvenance
  /** Auxiliary fields are recorded but excluded from critical-operation evaluation. */
  critical: boolean
}

interface BaseStageEvent {
  eventId: string
  problemId: string
  stage: CognitiveStage
  timestamp: number
}

export type StageInteractionEvent =
  | (BaseStageEvent & {
      type: 'stage_started'
      baselineSupportLevel: SupportLevel
    })
  | (BaseStageEvent & {
      type: 'field_initialized'
      field: StageFieldSnapshot
    })
  | (BaseStageEvent & {
      type: 'field_changed'
      fieldId: string
      previousValue: string
      value: string
      source: FieldProvenance
      critical: boolean
    })
  | (BaseStageEvent & {
      type: 'hint_shown'
      supportLevel: SupportLevel
      source: StageEventSource
      hintText: string
      revealedFieldIds: string[]
    })
  | (BaseStageEvent & {
      type: 'help_requested'
      fromSupportLevel: SupportLevel
      toSupportLevel: SupportLevel
    })
  | (BaseStageEvent & {
      type: 'check_submitted'
      checkIndex: number
      fields: StageFieldSnapshot[]
      fieldCorrectness: Array<boolean | null>
    })
  | (BaseStageEvent & {
      type: 'stage_completed'
      fields: StageFieldSnapshot[]
      fieldCorrectness: Array<boolean | null>
    })
  | (BaseStageEvent & {
      type: 'system_error'
      errorCode: string
    })
  | (BaseStageEvent & {
      type: 'stage_entered'
      baselineSupportLevel: SupportLevel
    })
  | (BaseStageEvent & {
      type: 'stage_first_interaction'
      interactionType: 'field_focus' | 'field_change' | 'hint_view' | 'check' | 'help_request'
    })
  | (BaseStageEvent & {
      type: 'stage_completed_actual'
      completionReason: 'confirmed_correct' | 'advanced_to_next_stage' | 'problem_submitted'
    })

export interface StageEventLog {
  problemId: string
  stage: CognitiveStage
  events: StageInteractionEvent[]
}

export interface FieldModificationRecord {
  fieldId: string
  previousValue: string
  value: string
  source: FieldProvenance
  timestamp: number
}

export interface StageInteractionSummary {
  problemId: string
  stage: CognitiveStage
  firstResponseAt: number | null
  firstResponse: StageFieldSnapshot | null
  modifications: FieldModificationRecord[]
  checkSnapshots: Array<Extract<StageInteractionEvent, { type: 'check_submitted' }>>
  hintsShown: Array<Extract<StageInteractionEvent, { type: 'hint_shown' }>>
  helpRequests: Array<Extract<StageInteractionEvent, { type: 'help_requested' }>>
  completedAt: number | null
  logValid: boolean
  validationErrors: string[]
}

export interface UpstreamAttributionEvidence {
  sourceStage: 'understand' | 'structure'
  targetStage: 'structure' | 'calculate'
  impact: 'caused' | 'not_caused' | 'unknown'
  ruleId: string | null
}

export interface V2ProblemRecord {
  recordId: string
  participantId: string
  condition: AdaptiveV2Condition
  sessionId: number
  problemId: string
  problemOrder: number
  baselineSupportLevels: StageSupportLevels
  nextSupportLevels: StageSupportLevels
  userAnswers: number[]
  correctAnswers: number[]
  isCorrect: boolean
  events: Record<CognitiveStage, StageEventLog>
  evaluations: StageEvaluations
  decisions: Record<CognitiveStage, StageDecision>
  upstreamAttributions?: UpstreamAttributionEvidence[]
  algorithmVersion: string
  configurationVersion: string
  completedAt: number
  reflectionText: string
  reflectionSkipped: boolean
  perceivedOwnership: 1 | 2 | 3 | 4 | 5 | null
  perceivedDifficulty: 1 | 2 | 3 | 4 | 5 | null
  reflectionSubmittedAt: number | null
}

export interface V2ActiveProblem {
  problemId: string
  problemOrder: number
  baselineSupportLevels: StageSupportLevels
  logs: Record<CognitiveStage, StageEventLog>
}

export interface V2ParticipantLearningState {
  participantId: string
  condition: AdaptiveV2Condition
  sessionId: number
  currentQuestionIndex: number
  learnerState: AdaptiveV2LearnerState
  activeProblem: V2ActiveProblem | null
  records: V2ProblemRecord[]
  pendingRecordId: string | null
  completed: boolean
}
