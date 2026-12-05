import type {
  CognitiveStage,
  SupportLevel,
  V2ProblemRecord,
} from './types'

export interface SupportExposureObservation {
  stage: CognitiveStage
  baselineSupportLevel: SupportLevel
  effectiveSupportLevel: SupportLevel
  helpRequestCount: number
}

export interface StageSupportExposureStats {
  observations: number
  baselineLevelCounts: Record<SupportLevel, number>
  effectiveLevelCounts: Record<SupportLevel, number>
  helpRequestCount: number
}

export interface SupportExposureStats {
  totalObservations: number
  totalHelpRequests: number
  byStage: Record<CognitiveStage, StageSupportExposureStats>
}

const stages: CognitiveStage[] = ['understand', 'structure', 'calculate']

function emptyLevelCounts(): Record<SupportLevel, number> {
  return { 0: 0, 1: 0, 2: 0, 3: 0 }
}

function emptyStageStats(): StageSupportExposureStats {
  return {
    observations: 0,
    baselineLevelCounts: emptyLevelCounts(),
    effectiveLevelCounts: emptyLevelCounts(),
    helpRequestCount: 0,
  }
}

export function calculateSupportExposure(
  observations: SupportExposureObservation[],
): SupportExposureStats {
  const byStage = Object.fromEntries(stages.map((stage) => [stage, emptyStageStats()])) as
    Record<CognitiveStage, StageSupportExposureStats>

  observations.forEach((observation) => {
    const stats = byStage[observation.stage]
    stats.observations += 1
    stats.baselineLevelCounts[observation.baselineSupportLevel] += 1
    stats.effectiveLevelCounts[observation.effectiveSupportLevel] += 1
    stats.helpRequestCount += observation.helpRequestCount
  })

  return {
    totalObservations: observations.length,
    totalHelpRequests: observations.reduce((sum, item) => sum + item.helpRequestCount, 0),
    byStage,
  }
}

export function supportExposureFromRecords(records: V2ProblemRecord[]): SupportExposureStats {
  return calculateSupportExposure(records.flatMap((record) => stages.map((stage) => ({
    stage,
    baselineSupportLevel: record.baselineSupportLevels[stage],
    effectiveSupportLevel: record.evaluations[stage].maxEffectiveSupportLevel,
    helpRequestCount: record.evaluations[stage].helpRequestCount,
  }))))
}
