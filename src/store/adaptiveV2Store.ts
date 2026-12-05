import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import {
  E_FIXED_FADING_CONFIG,
  appendStageEvent,
  completeV2Problem,
  createAdaptiveV2LearnerState,
  createStageEventLog,
  deriveDeterministicAttributions,
  supportExposureFromRecords,
} from '../adaptive-v2'
import type {
  AdaptiveV2Condition,
  CognitiveStage,
  StageInteractionEvent,
  StageSupportLevels,
  UpstreamAttributionEvidence,
  V2ParticipantLearningState,
  V2ProblemRecord,
} from '../adaptive-v2'
import { ADAPTIVE_V2_CONFIG } from '../adaptive-v2/config'
import { allExperimentVersions } from '../experimentVersions'
import { childRequestSupportChange, supportChangesFromV2Record } from '../measurement/microSurvey'
import { buildWithdrawalOutcome, withdrawalFromStageEntry } from '../measurement/withdrawal'
import { commonStageRecordsFromV2 } from '../measurement/commonStageProcess'
import { useMicroSurveyStore } from './microSurveyStore'

type ReflectionUpdate = {
  reflectionText: string
  reflectionSkipped: boolean
  perceivedOwnership: 1 | 2 | 3 | 4 | 5 | null
  perceivedDifficulty: 1 | 2 | 3 | 4 | 5 | null
  reflectionSubmittedAt: number
}

type AdaptiveV2Store = {
  participants: Record<string, V2ParticipantLearningState>
  initializeParticipant: (
    participantId: string,
    condition: AdaptiveV2Condition,
    sessionId?: number,
  ) => void
  startProblem: (
    participantId: string,
    problemId: string,
    problemOrder: number,
    supportLevels: StageSupportLevels,
  ) => void
  appendEvent: (participantId: string, event: StageInteractionEvent) => void
  completeProblem: (
    participantId: string,
    answers: number[],
    correctAnswers: number[],
    attributions?: UpstreamAttributionEvidence[],
  ) => V2ProblemRecord | null
  saveReflection: (participantId: string, update: ReflectionUpdate) => void
  advanceProblem: (participantId: string, totalProblems: number) => void
  exportAllV2Data: () => void
  resetForTests: () => void
}

const isV2Condition = (condition: string): condition is AdaptiveV2Condition =>
  condition === 'adaptive_v2' || condition === 'fixed_fading'

function initialParticipant(
  participantId: string,
  condition: AdaptiveV2Condition,
  sessionId = Date.now(),
): V2ParticipantLearningState {
  return {
    participantId,
    condition,
    sessionId,
    currentQuestionIndex: 0,
    learnerState: createAdaptiveV2LearnerState(),
    activeProblem: null,
    records: [],
    pendingRecordId: null,
    completed: false,
  }
}

function stageStartedEvent(
  participant: V2ParticipantLearningState,
  problemId: string,
  stage: CognitiveStage,
  level: StageSupportLevels[CognitiveStage],
): StageInteractionEvent {
  return {
    type: 'stage_started',
    eventId: `${participant.sessionId}:${problemId}:${stage}:started`,
    problemId,
    stage,
    timestamp: Date.now(),
    baselineSupportLevel: level,
  }
}

export const useAdaptiveV2Store = create<AdaptiveV2Store>()(persist((set, get) => ({
  participants: {},

  initializeParticipant: (participantId, condition, sessionId) => {
    if (!isV2Condition(condition)) return
    set((state) => {
      if (state.participants[participantId]) return state
      return {
        participants: {
          ...state.participants,
          [participantId]: initialParticipant(participantId, condition, sessionId),
        },
      }
    })
  },

  startProblem: (participantId, problemId, problemOrder, supportLevels) => {
    set((state) => {
      const participant = state.participants[participantId]
      if (!participant) return state
      if (participant.activeProblem?.problemId === problemId) return state
      if (participant.records.some((record) => record.problemId === problemId)) return state

      const stages: CognitiveStage[] = ['understand', 'structure', 'calculate']
      const logs = Object.fromEntries(stages.map((stage) => {
        let log = createStageEventLog(problemId, stage)
        log = appendStageEvent(log, stageStartedEvent(participant, problemId, stage, supportLevels[stage]))
        return [stage, log]
      })) as NonNullable<V2ParticipantLearningState['activeProblem']>['logs']

      return {
        participants: {
          ...state.participants,
          [participantId]: {
            ...participant,
            activeProblem: { problemId, problemOrder, baselineSupportLevels: { ...supportLevels }, logs },
          },
        },
      }
    })
  },

  appendEvent: (participantId, event) => {
    const participantBefore = get().participants[participantId]
    const activeBefore = participantBefore?.activeProblem
    if (participantBefore && activeBefore && event.type === 'help_requested') {
      useMicroSurveyStore.getState().saveSupportChanges([childRequestSupportChange({
        participantId,
        sessionId: participantBefore.sessionId,
        condition: participantBefore.condition,
        problemId: event.problemId,
        problemSequence: activeBefore.problemOrder,
        stage: event.stage,
        previousSupportLevel: event.fromSupportLevel,
        newSupportLevel: event.toSupportLevel,
        eventId: event.eventId,
        timestamp: event.timestamp,
      })])
    }
    if (participantBefore && activeBefore && event.type === 'stage_entered') {
      const previousRecord = participantBefore.records.find(
        (record) => record.problemOrder === activeBefore.problemOrder - 1,
      ) ?? null
      const withdrawal = withdrawalFromStageEntry({
        participantId,
        sessionId: participantBefore.sessionId,
        condition: participantBefore.condition,
        currentProblemId: activeBefore.problemId,
        currentProblemSequence: activeBefore.problemOrder,
        currentBaselineLevel: activeBefore.baselineSupportLevels[event.stage],
        stage: event.stage,
        enteredAt: event.timestamp,
        previousRecord,
      })
      if (withdrawal) useMicroSurveyStore.getState().saveWithdrawalExperienced(withdrawal)
    }
    set((state) => {
      const participant = state.participants[participantId]
      const active = participant?.activeProblem
      if (!participant || !active || active.problemId !== event.problemId) return state
      if (
        (event.type === 'stage_entered' || event.type === 'stage_first_interaction' ||
          event.type === 'stage_completed_actual') &&
        active.logs[event.stage].events.some((item) => item.type === event.type)
      ) return state
      const updatedLog = appendStageEvent(active.logs[event.stage], event)
      if (updatedLog === active.logs[event.stage]) return state
      return {
        participants: {
          ...state.participants,
          [participantId]: {
            ...participant,
            activeProblem: {
              ...active,
              logs: { ...active.logs, [event.stage]: updatedLog },
            },
          },
        },
      }
    })
  },

  completeProblem: (participantId, answers, correctAnswers, attributions = []) => {
    const before = get().participants[participantId]
    const active = before?.activeProblem
    if (!before || !active) return null
    const recordId = `${before.sessionId}:${active.problemId}`
    const existing = before.records.find((record) => record.recordId === recordId)
    if (existing) return existing

    const actualAttributions = attributions.length
      ? attributions
      : deriveDeterministicAttributions(active.logs)
    const result = completeV2Problem({
      participantId,
      condition: before.condition,
      sessionId: before.sessionId,
      problemId: active.problemId,
      problemOrder: active.problemOrder,
      baselineSupportLevels: active.baselineSupportLevels,
      logs: active.logs,
      learnerState: before.learnerState,
      answers,
      correctAnswers,
      attributions: actualAttributions,
      fixedConfiguration: before.condition === 'fixed_fading'
        ? E_FIXED_FADING_CONFIG
        : undefined,
    })
    useMicroSurveyStore.getState().saveSupportChanges(supportChangesFromV2Record(result.record))

    set((state) => {
      const participant = state.participants[participantId]
      if (!participant || participant.records.some((record) => record.recordId === recordId)) return state
      return {
        participants: {
          ...state.participants,
          [participantId]: {
            ...participant,
            learnerState: result.learnerState,
            records: [...participant.records, result.record],
            pendingRecordId: result.record.recordId,
          },
        },
      }
    })
    return result.record
  },

  saveReflection: (participantId, update) => {
    set((state) => {
      const participant = state.participants[participantId]
      if (!participant?.pendingRecordId) return state
      return {
        participants: {
          ...state.participants,
          [participantId]: {
            ...participant,
            records: participant.records.map((record) =>
              record.recordId === participant.pendingRecordId ? { ...record, ...update } : record),
            pendingRecordId: null,
          },
        },
      }
    })
  },

  advanceProblem: (participantId, totalProblems) => {
    set((state) => {
      const participant = state.participants[participantId]
      if (!participant) return state
      const next = participant.currentQuestionIndex + 1
      return {
        participants: {
          ...state.participants,
          [participantId]: {
            ...participant,
            currentQuestionIndex: Math.min(next, totalProblems),
            activeProblem: null,
            completed: next >= totalProblems,
          },
        },
      }
    })
  },

  exportAllV2Data: () => {
    const micro = useMicroSurveyStore.getState()
    const v2Withdrawals = micro.withdrawalExperiencedEvents.filter(
      (event) => event.condition === 'adaptive_v2' || event.condition === 'fixed_fading',
    )
    const problemRecords = Object.values(get().participants).flatMap((participant) => participant.records)
    const withdrawalOutcomes = v2Withdrawals.flatMap((withdrawal) => {
      const record = problemRecords.find((item) =>
        item.participantId === withdrawal.participantId &&
        item.sessionId === withdrawal.sessionId &&
        item.problemId === withdrawal.experiencedProblemId)
      if (!record) return []
      const q3 = micro.responses.find((event) =>
        event.questionId === 'Q3_POST_FADE_CONFIDENCE' &&
        event.relatedWithdrawalEventId === withdrawal.eventId) ?? null
      return [buildWithdrawalOutcome(withdrawal, record, q3)]
    })
    const payload = {
      schemaVersion: 'interaction_withdrawal_v1',
      exportedAt: new Date().toISOString(),
      algorithmVersion: ADAPTIVE_V2_CONFIG.algorithmVersion,
      algorithmVersions: allExperimentVersions(),
      experimentVersions: allExperimentVersions(),
      fixedConfiguration: E_FIXED_FADING_CONFIG,
      participants: Object.fromEntries(Object.entries(get().participants).map(([id, participant]) => [
        id,
        {
          ...participant,
          supportExposure: supportExposureFromRecords(participant.records),
        },
      ])),
      problemRecords,
      stageProcessRecords: problemRecords.flatMap(commonStageRecordsFromV2),
      supportDecisionChanges: micro.supportChanges.filter(
        (event) => event.condition === 'adaptive_v2' || event.condition === 'fixed_fading',
      ),
      withdrawalExperiencedEvents: v2Withdrawals,
      withdrawalOutcomes,
      questionnaireResponses: micro.responses.filter(
        (event) => event.condition === 'adaptive_v2' || event.condition === 'fixed_fading',
      ),
      supportChanges: micro.supportChanges.filter(
        (event) => event.condition === 'adaptive_v2' || event.condition === 'fixed_fading',
      ),
      recordingSyncEvents: micro.recordingSyncEvents.filter((event) =>
        problemRecords.some((record) => record.participantId === event.participantId && record.sessionId === event.sessionId)),
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `adaptive-v2-export_${payload.exportedAt}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  },

  resetForTests: () => set({ participants: {} }),
}), {
  name: 'adaptive-v2-learning-v1',
  version: 1,
  partialize: (state) => ({ participants: state.participants }),
}))
