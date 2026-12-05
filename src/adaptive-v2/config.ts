import type {
  FixedFadingConfiguration,
  StageLearningState,
  StageLearningStates,
  StageSupportLevels,
  SupportLevel,
} from './types'

export interface AdaptiveV2Configuration {
  algorithmVersion: string
  configurationVersion: string
  minSupportLevel: SupportLevel
  maxSupportLevel: SupportLevel
  maxChangePerProblem: 1
  exploratoryFading: {
    enabled: boolean
    minValidExposures: number
  }
  fade: {
    consecutiveSuccessesRequired: number
  }
  restore: {
    consecutiveDifficultiesRequired: number
  }
  uncertainEvidencePolicy: 'maintain'
  dataQuality: {
    consecutiveUnevaluableWarningThreshold: number
  }
}

export const ADAPTIVE_V2_CONFIG: AdaptiveV2Configuration = {
  algorithmVersion: 'adaptive_v2_0.2',
  configurationVersion: 'pilot_02_exploration_evidence_split',
  minSupportLevel: 0,
  maxSupportLevel: 3,
  maxChangePerProblem: 1,
  exploratoryFading: {
    enabled: true,
    minValidExposures: 2,
  },
  fade: {
    consecutiveSuccessesRequired: 2,
  },
  restore: {
    consecutiveDifficultiesRequired: 2,
  },
  uncertainEvidencePolicy: 'maintain',
  dataQuality: {
    consecutiveUnevaluableWarningThreshold: 2,
  },
}

export const D_INITIAL_SUPPORT_LEVELS: StageSupportLevels = {
  understand: 3,
  structure: 3,
  calculate: 3,
}

const createStageState = (baselineSupportLevel: SupportLevel): StageLearningState => ({
  baselineSupportLevel,
  consecutiveSuccesses: 0,
  consecutiveDifficulties: 0,
  validExposureCountAtLevel: 0,
  l3ExplorationStatus: 'unexplored',
  consecutiveUnevaluable: 0,
  dataQualityWarning: null,
  lastDecision: null,
  lastDecisionReason: null,
  evidenceHistory: [],
})

export function createInitialStageStates(
  levels: StageSupportLevels = D_INITIAL_SUPPORT_LEVELS,
): StageLearningStates {
  return {
    understand: createStageState(levels.understand),
    structure: createStageState(levels.structure),
    calculate: createStageState(levels.calculate),
  }
}

/**
 * Researcher-approved fixed sequence for the formal E condition.
 */
export const E_FIXED_FADING_CONFIG: FixedFadingConfiguration = {
  configurationVersion: 'fixed_fading_formal_3-3-2-2-1-1-0-0_v1',
  isFrozen: true,
  sequence: ([3, 3, 2, 2, 1, 1, 0, 0] as SupportLevel[]).map((supportLevel, index) => ({
    problemOrder: index + 1,
    supportLevel,
  })),
}
