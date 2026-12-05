import type { CognitiveStage, StageSupportLevels, SupportLevel } from './types'

export function freezeBaselineSupport(levels: StageSupportLevels): StageSupportLevels {
  return { ...levels }
}

export function applyHelpRequest(current: SupportLevel): SupportLevel {
  return Math.min(3, current + 1) as SupportLevel
}

export function effectiveSupportLevel(
  baseline: SupportLevel,
  helpRequestCount: number,
): SupportLevel {
  return Math.min(3, baseline + Math.max(0, helpRequestCount)) as SupportLevel
}

export function requestStageHelp(
  effectiveLevels: StageSupportLevels,
  stage: CognitiveStage,
): StageSupportLevels {
  return { ...effectiveLevels, [stage]: applyHelpRequest(effectiveLevels[stage]) }
}
