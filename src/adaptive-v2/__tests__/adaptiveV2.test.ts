import { describe, expect, it } from 'vitest'

import {
  ADAPTIVE_V2_CONFIG,
  AdaptiveV2Policy,
  FixedFadingPolicy,
  applyHelpRequest,
  createAdaptiveV2LearnerState,
  createInitialStageStates,
  evaluateStage,
  extractEvidence,
  updateProblemSupport,
  updateStageSupport,
} from '..'
import type {
  AdaptiveV2LearnerState,
  CognitiveStage,
  FixedFadingConfiguration,
  RawStageObservation,
  StageEvaluation,
  StageEvaluations,
  StageLearningState,
  SupportLevel,
} from '..'

function evaluation(
  stage: CognitiveStage,
  overrides: Partial<StageEvaluation> = {},
): StageEvaluation {
  return {
    stage,
    firstAttemptCorrect: true,
    finalAnswerCorrect: true,
    errorType: null,
    errorOrigin: 'none',
    baselineSupportLevel: 2,
    maxEffectiveSupportLevel: 2,
    helpRequestCount: 0,
    selfCorrected: false,
    responseBeforeHint: true,
    childCompletedCriticalOperation: true,
    directAnswerProvided: false,
    assessmentConfidence: 'high',
    evaluationStatus: 'valid',
    assessmentIssue: null,
    validExposure: true,
    ...overrides,
  }
}

function evaluations(overrides: Partial<Record<CognitiveStage, StageEvaluation>> = {}): StageEvaluations {
  return {
    understand: overrides.understand ?? evaluation('understand'),
    structure: overrides.structure ?? evaluation('structure'),
    calculate: overrides.calculate ?? evaluation('calculate'),
  }
}

function stateAt(
  level: SupportLevel,
  overrides: Partial<StageLearningState> = {},
): StageLearningState {
  return {
    baselineSupportLevel: level,
    consecutiveSuccesses: 0,
    consecutiveDifficulties: 0,
    validExposureCountAtLevel: 0,
    l3ExplorationStatus: 'unexplored',
    consecutiveUnevaluable: 0,
    dataQualityWarning: null,
    lastDecision: null,
    lastDecisionReason: null,
    evidenceHistory: [],
    ...overrides,
  }
}

describe('Adaptive Fading V2', () => {
  it('Test 1: keeps the three stage states independent', () => {
    const learner: AdaptiveV2LearnerState = {
      stages: {
        understand: stateAt(2, { consecutiveSuccesses: 1 }),
        structure: stateAt(2),
        calculate: stateAt(2),
      },
      processedProblemIds: [],
    }
    const insufficient = (stage: CognitiveStage) => evaluation(stage, {
      finalAnswerCorrect: null,
      errorOrigin: 'unknown',
      evaluationStatus: 'ambiguous',
    })
    const result = updateProblemSupport(learner, 'M001', evaluations({
      structure: insufficient('structure'),
      calculate: insufficient('calculate'),
    }))

    expect(result.state.stages.understand.baselineSupportLevel).toBe(1)
    expect(result.state.stages.structure.baselineSupportLevel).toBe(2)
    expect(result.state.stages.calculate.baselineSupportLevel).toBe(2)
  })

  it('Test 2: performs exploratory fading from L3 after valid exposures', () => {
    const previous = stateAt(3, { validExposureCountAtLevel: 1 })
    const result = updateStageSupport('M002', previous, evaluation('understand', {
      baselineSupportLevel: 3,
      maxEffectiveSupportLevel: 3,
    }))

    expect(result.decision).toMatchObject({
      decision: 'fade',
      reason: 'exploratory_fading',
      previousSupportLevel: 3,
      nextSupportLevel: 2,
    })
    expect(result.decision.reason).not.toBe('stable_success')
  })

  it('Test 3: fades L2 to L1 after two reliable successes', () => {
    const result = updateStageSupport(
      'M002',
      stateAt(2, { consecutiveSuccesses: 1 }),
      evaluation('structure'),
    )
    expect(result.decision.decision).toBe('fade')
    expect(result.decision.reason).toBe('stable_success')
    expect(result.state.baselineSupportLevel).toBe(1)
  })

  it('Test 4: restores L1 to L2 after two reliable difficulties', () => {
    const difficulty = evaluation('calculate', {
      finalAnswerCorrect: false,
      errorType: 'arithmetic_error',
      errorOrigin: 'local',
    })
    const result = updateStageSupport(
      'M002',
      stateAt(1, { consecutiveDifficulties: 1 }),
      difficulty,
    )
    expect(result.decision).toMatchObject({
      decision: 'restore',
      reason: 'repeated_difficulty',
      nextSupportLevel: 2,
    })
  })

  it('Test 5: maintains after one ordinary error', () => {
    const result = updateStageSupport('M001', stateAt(1), evaluation('structure', {
      finalAnswerCorrect: false,
      errorType: 'incorrect_mathematical_structure',
      errorOrigin: 'local',
    }))
    expect(result.decision.decision).toBe('maintain')
    expect(result.state.consecutiveDifficulties).toBe(1)
  })

  it('Test 6: treats unassisted self-correction as weak completion', () => {
    const observation: RawStageObservation = {
      stage: 'understand',
      baselineSupportLevel: 2,
      maxEffectiveSupportLevel: 2,
      helpRequestCount: 0,
      reachedStage: true,
      finalResponseSubmitted: true,
      finalFieldCorrectness: [true, true, true],
      fieldProvenance: ['child_entered', 'child_entered', 'child_entered'],
      criticalFieldMask: [true, true, true],
      attempts: [
        { timestamp: 1, fieldCorrectness: [false, true, true], occurredAfterHint: false },
        { timestamp: 2, fieldCorrectness: [true, true, true], occurredAfterHint: false },
      ],
      responseBeforeHint: true,
      directAnswerProvided: false,
      upstreamErrorImpact: 'not_applicable',
      assessmentConfidence: 'high',
      systemError: false,
      logValid: true,
      deterministicErrorType: null,
      validExposure: true,
    }
    const evidence = extractEvidence(evaluateStage(observation))
    expect(evidence.evidenceType).toBe('weak_completion')
  })

  it('Test 7: does not count success after extra help as reliable success', () => {
    const result = updateStageSupport('M001', stateAt(1, { consecutiveSuccesses: 1 }), evaluation('understand', {
      baselineSupportLevel: 1,
      maxEffectiveSupportLevel: 2,
      helpRequestCount: 1,
    }))
    expect(result.decision.evidenceType).toBe('assisted_success')
    expect(result.state.consecutiveSuccesses).toBe(0)
    expect(result.state.baselineSupportLevel).toBe(1)
  })

  it('Test 8: does not turn an upstream error into calculation difficulty', () => {
    const result = updateStageSupport('M001', stateAt(1, { consecutiveDifficulties: 1 }), evaluation('calculate', {
      finalAnswerCorrect: false,
      errorType: 'arithmetic_error',
      errorOrigin: 'upstream',
    }))
    expect(result.decision.evidenceType).toBe('insufficient_upstream_interference')
    expect(result.state.consecutiveDifficulties).toBe(0)
    expect(result.decision.counterInterruption).toMatchObject({
      previousConsecutiveDifficulties: 1,
    })
    expect(result.state.baselineSupportLevel).toBe(1)
  })

  it('Test 9: maintains when evaluation confidence is insufficient', () => {
    const result = updateStageSupport('M001', stateAt(2), evaluation('structure', {
      finalAnswerCorrect: null,
      errorOrigin: 'unknown',
      assessmentConfidence: 'low',
      evaluationStatus: 'ambiguous',
    }))
    expect(result.decision).toMatchObject({
      decision: 'maintain',
      evidenceType: 'insufficient_correctness_unknown',
    })
  })

  it('Test 10: respects support boundaries and one-level help increments', () => {
    const atZero = updateStageSupport('M001', stateAt(0, { consecutiveSuccesses: 1 }), evaluation('understand', {
      baselineSupportLevel: 0,
      maxEffectiveSupportLevel: 0,
    }))
    expect(atZero.state.baselineSupportLevel).toBe(0)
    expect(applyHelpRequest(1)).toBe(2)
    expect(applyHelpRequest(3)).toBe(3)
  })

  it('Test 11: Fixed Fading depends only on the configured sequence', () => {
    const config: FixedFadingConfiguration = {
      configurationVersion: 'test_fixed_01',
      isFrozen: true,
      sequence: [
        { problemOrder: 1, supportLevel: 3 },
        { problemOrder: 2, supportLevel: 2 },
      ],
    }
    const policy = new FixedFadingPolicy(config)
    expect(policy.getBaselineSupportLevels(2)).toEqual({ understand: 2, structure: 2, calculate: 2 })
    expect(policy.configurationVersion).toBe('test_fixed_01')
  })

  it('Test 12: ignores duplicate problem completion events', () => {
    const policy = new AdaptiveV2Policy()
    const first = policy.completeProblem(createAdaptiveV2LearnerState(), 'M001', evaluations())
    const second = policy.completeProblem(first.state, 'M001', evaluations())
    expect(second.duplicateCompletionIgnored).toBe(true)
    expect(second.state).toBe(first.state)
    expect(second.decisions.understand.reason).toBe('duplicate_completion_ignored')
  })

  it('initializes all D stages at L3 and keeps configuration versioned', () => {
    const states = createInitialStageStates()
    expect(Object.values(states).map((state) => state.baselineSupportLevel)).toEqual([3, 3, 3])
    expect(ADAPTIVE_V2_CONFIG).toMatchObject({
      algorithmVersion: 'adaptive_v2_0.2',
      configurationVersion: 'pilot_02_exploration_evidence_split',
    })
  })

  it('refuses to treat an unfrozen E sequence as formal configuration', () => {
    const policy = new FixedFadingPolicy({
      configurationVersion: 'draft',
      isFrozen: false,
      sequence: [],
    })
    expect(() => policy.assertReadyForFormalUse()).toThrow(/not frozen/)
  })
})
