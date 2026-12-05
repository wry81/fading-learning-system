import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import type { Participant, Session, StudyCondition } from '../types'
import { allExperimentVersions } from '../experimentVersions'
import { useMicroSurveyStore } from './microSurveyStore'
import { commonStageRecordsFromLegacy } from '../measurement/commonStageProcess'

type ParticipantStore = {
  participants: Participant[]
  getAllParticipants: () => Participant[]
  getParticipant: (id: string) => Participant | null
  createParticipant: (id: string) => Participant
  saveParticipant: (participant: Participant) => void
  saveSession: (participantId: string, session: Session) => void
  exportAllData: () => void
}

const nowIso = () => new Date().toISOString()

export function detectCondition(id: string): StudyCondition {
  const prefix = id.trim().charAt(0).toUpperCase()
  if (prefix === 'A') return 'fading'
  if (prefix === 'B') return 'fixed'
  if (prefix === 'C') return 'no_ai'
  if (prefix === 'D') return 'adaptive_v2'
  if (prefix === 'E') return 'fixed_fading'
  return 'fading'
}

export const useParticipantStore = create<ParticipantStore>()(persist((set, get) => ({
  participants: [],

  getAllParticipants: () => get().participants,

  getParticipant: (id: string) => {
    const trimmed = id.trim()
    return get().participants.find((p) => p.id === trimmed) ?? null
  },

  createParticipant: (id: string) => {
    const trimmed = id.trim()
    const existing = get().participants.find((p) => p.id === trimmed)
    if (existing) return existing

    const p: Participant = {
      id: trimmed,
      condition: detectCondition(trimmed),
      createdAt: nowIso(),
      sessions: [],
    }

    set((state) => ({ participants: [p, ...state.participants] }))
    return p
  },

  saveParticipant: (participant: Participant) => {
    set((state) => ({
      participants: state.participants.some((p) => p.id === participant.id)
        ? state.participants.map((p) => (p.id === participant.id ? participant : p))
        : [participant, ...state.participants],
    }))
  },

  saveSession: (participantId: string, session: Session) => {
    set((state) => ({
      participants: state.participants.map((participant) => {
        if (participant.id !== participantId) return participant
        const existingIndex = participant.sessions.findIndex(
          (item) => item.sessionId === session.sessionId,
        )
        const sessions =
          existingIndex === -1
            ? [...participant.sessions, session]
            : participant.sessions.map((item, index) =>
                index === existingIndex ? session : item,
              )
        return { ...participant, sessions }
      }),
    }))
  },

  exportAllData: () => {
    const micro = useMicroSurveyStore.getState()
    const problemRecords = get().participants.flatMap((participant) =>
      participant.sessions.flatMap((session) => session.answers))
    const payload = {
      schemaVersion: 'interaction_withdrawal_v1',
      exportedAt: nowIso(),
      algorithmVersions: allExperimentVersions(),
      experimentVersions: allExperimentVersions(),
      participants: get().participants,
      problemRecords,
      stageProcessRecords: problemRecords.flatMap(commonStageRecordsFromLegacy),
      questionnaireResponses: useMicroSurveyStore.getState().responses.filter(
        (event) => event.condition === 'fading' || event.condition === 'fixed' || event.condition === 'no_ai',
      ),
      supportChanges: useMicroSurveyStore.getState().supportChanges.filter(
        (event) => event.condition === 'fading' || event.condition === 'fixed' || event.condition === 'no_ai',
      ),
      supportDecisionChanges: micro.supportChanges.filter(
        (event) => event.condition === 'fading' || event.condition === 'fixed' || event.condition === 'no_ai',
      ),
      withdrawalExperiencedEvents: [],
      withdrawalOutcomes: [],
      recordingSyncEvents: micro.recordingSyncEvents.filter((event) =>
        get().participants.some((participant) => participant.id === event.participantId)),
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `fading-learning-system_export_${payload.exportedAt}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  },
}), {
  name: 'fading-learning-participants-v1',
  version: 1,
  partialize: (state) => ({ participants: state.participants }),
}))
