import { ADAPTIVE_V2_CONFIG } from '../config'
import { updateProblemSupport } from '../adaptiveFadingEngine'
import type { AdaptiveV2Configuration } from '../config'
import type {
  AdaptiveV2LearnerState,
  ProblemDecisionResult,
  StageEvaluations,
  StageSupportLevels,
} from '../types'

export class AdaptiveV2Policy {
  private readonly config: AdaptiveV2Configuration

  constructor(config: AdaptiveV2Configuration = ADAPTIVE_V2_CONFIG) {
    this.config = config
  }

  getBaselineSupportLevels(state: AdaptiveV2LearnerState): StageSupportLevels {
    return {
      understand: state.stages.understand.baselineSupportLevel,
      structure: state.stages.structure.baselineSupportLevel,
      calculate: state.stages.calculate.baselineSupportLevel,
    }
  }

  completeProblem(
    state: AdaptiveV2LearnerState,
    problemId: string,
    evaluations: StageEvaluations,
  ): ProblemDecisionResult {
    return updateProblemSupport(state, problemId, evaluations, this.config)
  }
}
