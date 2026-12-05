import type {
  FixedFadingConfiguration,
  StageSupportLevels,
} from '../types'

export class FixedFadingPolicy {
  private readonly config: FixedFadingConfiguration

  constructor(config: FixedFadingConfiguration) {
    this.config = config
  }

  assertReadyForFormalUse(): void {
    if (!this.config.isFrozen) {
      throw new Error('Fixed Fading configuration is not frozen for formal use.')
    }
  }

  getBaselineSupportLevels(problemOrder: number): StageSupportLevels {
    const entry = this.config.sequence.find((item) => item.problemOrder === problemOrder)
    if (!entry) throw new Error(`No Fixed Fading support entry for problem ${problemOrder}.`)
    return {
      understand: entry.supportLevel,
      structure: entry.supportLevel,
      calculate: entry.supportLevel,
    }
  }

  get configurationVersion(): string {
    return this.config.configurationVersion
  }
}
