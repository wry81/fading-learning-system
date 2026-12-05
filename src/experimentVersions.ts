import { ADAPTIVE_V2_CONFIG, E_FIXED_FADING_CONFIG } from './adaptive-v2/config'
import type { StudyCondition } from './types'

export const QUESTIONNAIRE_VERSION = 'child_micro_survey_v2_5point'
export const ADAPTIVE_V1_ALGORITHM_VERSION = 'adaptive_v1_bkt_legacy'
export const FIXED_FADING_ALGORITHM_VERSION = 'fixed_fading_v2_0.1'
export const CONTINUOUS_FULL_SUPPORT_VERSION = 'continuous_full_support_v1'
export const NO_AI_SUPPORT_VERSION = 'no_ai_support_v1'

export interface ExperimentVersionInfo {
  algorithmName: string
  algorithmVersion: string
  configurationVersion: string | null
  questionnaireVersion: string
}

export function getExperimentVersion(condition: StudyCondition): ExperimentVersionInfo {
  if (condition === 'adaptive_v2') {
    return {
      algorithmName: 'adaptive_fading',
      algorithmVersion: ADAPTIVE_V2_CONFIG.algorithmVersion,
      configurationVersion: ADAPTIVE_V2_CONFIG.configurationVersion,
      questionnaireVersion: QUESTIONNAIRE_VERSION,
    }
  }
  if (condition === 'fixed_fading') {
    return {
      algorithmName: 'fixed_fading',
      algorithmVersion: FIXED_FADING_ALGORITHM_VERSION,
      configurationVersion: E_FIXED_FADING_CONFIG.configurationVersion,
      questionnaireVersion: QUESTIONNAIRE_VERSION,
    }
  }
  if (condition === 'fixed') {
    return {
      algorithmName: 'continuous_full_support',
      algorithmVersion: CONTINUOUS_FULL_SUPPORT_VERSION,
      configurationVersion: null,
      questionnaireVersion: QUESTIONNAIRE_VERSION,
    }
  }
  if (condition === 'no_ai') {
    return {
      algorithmName: 'no_ai_support',
      algorithmVersion: NO_AI_SUPPORT_VERSION,
      configurationVersion: null,
      questionnaireVersion: QUESTIONNAIRE_VERSION,
    }
  }
  return {
    algorithmName: 'adaptive_fading',
    algorithmVersion: ADAPTIVE_V1_ALGORITHM_VERSION,
    configurationVersion: null,
    questionnaireVersion: QUESTIONNAIRE_VERSION,
  }
}

export function allExperimentVersions(): Record<StudyCondition, ExperimentVersionInfo> {
  return {
    fading: getExperimentVersion('fading'),
    fixed: getExperimentVersion('fixed'),
    no_ai: getExperimentVersion('no_ai'),
    adaptive_v2: getExperimentVersion('adaptive_v2'),
    fixed_fading: getExperimentVersion('fixed_fading'),
  }
}
