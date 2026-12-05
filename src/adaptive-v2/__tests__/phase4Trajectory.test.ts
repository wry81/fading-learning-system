import { describe, expect, it } from 'vitest'

import {
  E_FIXED_FADING_CONFIG,
  calculateSupportExposure,
  runPrepilotTrajectorySimulations,
} from '..'
import type { CognitiveStage } from '..'

const stages: CognitiveStage[] = ['understand', 'structure', 'calculate']

describe('Phase 4 pre-pilot trajectory validation', () => {
  const reports = runPrepilotTrajectorySimulations()
  const report = (id: string) => reports.find((item) => item.id === id)!

  it('uses the formally frozen synchronized E sequence', () => {
    expect(E_FIXED_FADING_CONFIG.isFrozen).toBe(true)
    expect(E_FIXED_FADING_CONFIG.configurationVersion).toContain('fixed_fading_formal')
    expect(E_FIXED_FADING_CONFIG.sequence.map((item) => item.supportLevel)).toEqual([
      3, 3, 2, 2, 1, 1, 0, 0,
    ])
  })

  it('produces the expected high-ability fade trajectory independently for all stages', () => {
    const high = report('high')
    stages.forEach((stage) => {
      expect(high.supportTrajectory[stage]).toEqual([3, 3, 2, 2, 1, 1, 0, 0])
      expect(high.fadeCount[stage]).toBe(3)
      expect(high.restoreCount[stage]).toBe(0)
      expect(high.validEvidenceRatio[stage]).toBe(1)
    })
  })

  it('creates differentiated stage support for an uneven learner', () => {
    const uneven = report('uneven')
    expect(uneven.supportTrajectory.understand).toEqual([3, 3, 2, 2, 1, 1, 0, 0])
    expect(uneven.supportTrajectory.structure).toEqual([3, 3, 2, 2, 2, 2, 2, 2])
    expect(uneven.supportTrajectory.calculate).toEqual([3, 3, 2, 2, 2, 2, 2, 2])
    expect(uneven.helpRequestCount.structure).toBe(6)
    expect(uneven.validEvidenceRatio.calculate).toBe(0)
  })

  it('keeps frequent-help and self-correction cases from being treated as reliable success', () => {
    const help = report('help')
    const correction = report('correct')
    stages.forEach((stage) => {
      expect(help.supportTrajectory[stage]).toEqual([3, 3, 2, 2, 2, 2, 2, 2])
      expect(help.helpRequestCount[stage]).toBe(6)
      expect(correction.supportTrajectory[stage]).toEqual([3, 3, 2, 2, 2, 2, 2, 2])
      expect(correction.problems.slice(2).every(
        (problem) => problem.evidenceTypes[stage] === 'weak_completion',
      )).toBe(true)
    })
  })

  it('restores after two consecutive local difficulties and never moves more than one level', () => {
    const errors = report('errors')
    stages.forEach((stage) => {
      expect(errors.restoreCount[stage]).toBe(2)
      expect(errors.problems.every((problem) =>
        Math.abs(problem.nextSupportLevels[stage] - problem.baselineSupportLevels[stage]) <= 1,
      )).toBe(true)
    })
  })

  it('separates valid L3 exposure from persistent unknown performance evidence', () => {
    const stalled = report('calc_unknown')
    expect(stalled.supportTrajectory.calculate).toEqual([3, 3, 2, 2, 2, 2, 2, 2])
    expect(stalled.fadeCount.calculate).toBe(1)
    expect(stalled.validEvidenceRatio.calculate).toBe(0)
    expect(stalled.supportTrajectory.understand).not.toEqual(stalled.supportTrajectory.calculate)
  })

  it('counts baseline exposure, effective exposure, and help separately', () => {
    const stats = calculateSupportExposure([
      { stage: 'understand', baselineSupportLevel: 1, effectiveSupportLevel: 2, helpRequestCount: 1 },
      { stage: 'understand', baselineSupportLevel: 1, effectiveSupportLevel: 1, helpRequestCount: 0 },
      { stage: 'calculate', baselineSupportLevel: 0, effectiveSupportLevel: 2, helpRequestCount: 2 },
    ])
    expect(stats.totalHelpRequests).toBe(3)
    expect(stats.byStage.understand.baselineLevelCounts[1]).toBe(2)
    expect(stats.byStage.understand.effectiveLevelCounts).toMatchObject({ 1: 1, 2: 1 })
    expect(stats.byStage.calculate.baselineLevelCounts[0]).toBe(1)
    expect(stats.byStage.calculate.effectiveLevelCounts[2]).toBe(1)
  })
})
