import { describe, expect, it } from 'vitest'

import {
  createInitialStageStates,
  evaluateStage,
  extractEvidence,
  runPrepilotTrajectorySimulations,
  updateStageSupport,
} from '..'
import type {
  CognitiveStage,
  RawStageObservation,
  StageEvaluation,
  StageLearningState,
  SupportLevel,
} from '..'

function evaluation(
  stage: CognitiveStage,
  level: SupportLevel,
  overrides: Partial<StageEvaluation> = {},
): StageEvaluation {
  return {
    stage,
    firstAttemptCorrect: true,
    finalAnswerCorrect: true,
    errorType: null,
    errorOrigin: 'none',
    baselineSupportLevel: level,
    maxEffectiveSupportLevel: level,
    helpRequestCount: 0,
    selfCorrected: false,
    responseBeforeHint: true,
    childCompletedCriticalOperation: true,
    directAnswerProvided: level === 3,
    assessmentConfidence: 'high',
    evaluationStatus: 'valid',
    assessmentIssue: null,
    validExposure: true,
    ...overrides,
  }
}

function unknownAtL3(stage: CognitiveStage): StageEvaluation {
  return evaluation(stage, 3, {
    firstAttemptCorrect: false,
    finalAnswerCorrect: false,
    errorType: 'unknown',
    errorOrigin: 'unknown',
    assessmentIssue: 'upstream_attribution_unknown',
  })
}

function apply(
  state: StageLearningState,
  index: number,
  observation: StageEvaluation,
) {
  return updateStageSupport(`P${index}`, state, observation)
}

describe('Phase 5 exploration and evidence separation', () => {
  it('allows one L3 exploration from complete exposure even when performance is unknown', () => {
    let state = createInitialStageStates().calculate
    state = apply(state, 1, unknownAtL3('calculate')).state
    expect(state.l3ExplorationStatus).toBe('unexplored')
    const second = apply(state, 2, unknownAtL3('calculate'))
    expect(second.state.baselineSupportLevel).toBe(2)
    expect(second.state.l3ExplorationStatus).toBe('succeeded')
    expect(second.decision).toMatchObject({
      decision: 'fade',
      reason: 'exploratory_fading',
      evidenceType: 'insufficient_upstream_attribution',
    })
  })

  it('marks exploration failed after L2 restoration and prevents repeated exposure-only exploration', () => {
    let state = createInitialStageStates().calculate
    state = apply(state, 1, unknownAtL3('calculate')).state
    state = apply(state, 2, unknownAtL3('calculate')).state
    const difficulty = (level: SupportLevel) => evaluation('calculate', level, {
      firstAttemptCorrect: false,
      finalAnswerCorrect: false,
      errorType: 'arithmetic_error',
      errorOrigin: 'local',
      directAnswerProvided: false,
    })
    state = apply(state, 3, difficulty(2)).state
    const restored = apply(state, 4, difficulty(2))
    expect(restored.state).toMatchObject({
      baselineSupportLevel: 3,
      l3ExplorationStatus: 'failed',
    })
    expect(restored.decision.reason).toBe('exploration_failed_repeated_difficulty')

    state = restored.state
    for (let index = 5; index <= 8; index += 1) {
      state = apply(state, index, unknownAtL3('calculate')).state
    }
    expect(state.baselineSupportLevel).toBe(3)
    expect(state.l3ExplorationStatus).toBe('failed')
  })

  it('keeps distinct insufficient-evidence reasons and preserves unknown error type as difficulty', () => {
    const base = evaluation('calculate', 2)
    const cases: StageEvaluation[] = [
      { ...base, finalAnswerCorrect: null, evaluationStatus: 'ambiguous', assessmentIssue: 'correctness_unknown' },
      { ...base, finalAnswerCorrect: false, errorOrigin: 'unknown', assessmentIssue: 'upstream_attribution_unknown' },
      { ...base, evaluationStatus: 'ambiguous', assessmentIssue: 'invalid_log', validExposure: false },
      { ...base, assessmentConfidence: 'low', evaluationStatus: 'ambiguous', assessmentIssue: 'low_confidence' },
      { ...base, evaluationStatus: 'system_error', assessmentIssue: 'system_error', validExposure: false },
    ]
    expect(cases.map((item) => extractEvidence(item).evidenceType)).toEqual([
      'insufficient_correctness_unknown',
      'insufficient_upstream_attribution',
      'insufficient_invalid_log',
      'insufficient_low_confidence',
      'insufficient_system_error',
    ])

    const unknownErrorType = extractEvidence({
      ...base,
      firstAttemptCorrect: false,
      finalAnswerCorrect: false,
      errorType: 'unknown',
      errorOrigin: 'local',
      assessmentIssue: 'error_type_unknown',
    })
    expect(unknownErrorType).toMatchObject({
      evidenceType: 'reliable_difficulty',
      assessmentIssue: 'error_type_unknown',
    })
  })

  it('allows Calculate reliable success when correctness and autonomy are known', () => {
    const observation: RawStageObservation = {
      stage: 'calculate', baselineSupportLevel: 2, maxEffectiveSupportLevel: 2,
      helpRequestCount: 0, reachedStage: true, finalResponseSubmitted: true,
      finalFieldCorrectness: [true, true],
      fieldProvenance: ['child_entered', 'child_entered', 'system_prefilled'],
      criticalFieldMask: [true, true, false],
      attempts: [{ timestamp: 1, fieldCorrectness: [true, true], occurredAfterHint: true }],
      responseBeforeHint: false, directAnswerProvided: false,
      upstreamErrorImpact: 'not_caused', assessmentConfidence: 'high',
      systemError: false, logValid: true, deterministicErrorType: 'unknown', validExposure: true,
    }
    const result = extractEvidence(evaluateStage(observation))
    expect(result).toMatchObject({ evidenceType: 'reliable_success', assessmentIssue: null })
  })

  it('breaks reliable streaks on unevaluable opportunities and raises a quality warning', () => {
    let state: StageLearningState = {
      ...createInitialStageStates().understand,
      baselineSupportLevel: 2,
      consecutiveSuccesses: 1,
    }
    const cannotEvaluate = evaluation('understand', 2, {
      firstAttemptCorrect: null,
      finalAnswerCorrect: null,
      errorType: 'unknown',
      errorOrigin: 'unknown',
      evaluationStatus: 'ambiguous',
      assessmentIssue: 'correctness_unknown',
    })
    const first = apply(state, 1, cannotEvaluate)
    expect(first.state.consecutiveSuccesses).toBe(0)
    expect(first.decision.counterInterruption).toMatchObject({
      previousConsecutiveSuccesses: 1,
      reason: 'insufficient_correctness_unknown',
    })
    state = first.state
    const second = apply(state, 2, cannotEvaluate)
    expect(second.state.consecutiveUnevaluable).toBe(2)
    expect(second.decision.dataQualityWarning).toBe('consecutive_unevaluable_opportunities')
  })

  it('re-runs all seven profiles with corrected anti-oscillation trajectories', () => {
    const reports = Object.fromEntries(runPrepilotTrajectorySimulations().map((item) => [item.id, item]))
    expect(reports.low!.supportTrajectory.calculate).toEqual([3, 3, 2, 2, 3, 3, 3, 3])
    expect(reports.low!.fadeCount.calculate).toBe(1)
    expect(reports.low!.restoreCount.calculate).toBe(1)
    expect(reports.low!.problems.at(-1)!.decisions.calculate.l3ExplorationStatus).toBe('failed')
    expect(reports.calc_unknown!.supportTrajectory.calculate).toEqual([3, 3, 2, 2, 2, 2, 2, 2])
    expect(reports.uneven!.supportTrajectory.understand)
      .not.toEqual(reports.uneven!.supportTrajectory.structure)
  })
})
