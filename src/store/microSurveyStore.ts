import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import type { QuestionnaireResponseEvent, SupportChangeEvent } from '../measurement/microSurvey'
import type { WithdrawalExperiencedEvent } from '../measurement/withdrawal'

export interface RecordingSyncEvent {
  eventId: string
  eventType: 'recording_sync'
  participantId: string
  sessionId: number
  timestamp: number
  visibleCode: string
}

type MicroSurveyStore = {
  responses: QuestionnaireResponseEvent[]
  supportChanges: SupportChangeEvent[]
  presentations: Record<string, number>
  withdrawalExperiencedEvents: WithdrawalExperiencedEvent[]
  recordingSyncEvents: RecordingSyncEvent[]
  acknowledgedRecordingSyncIds: string[]
  markPresented: (eventId: string, timestamp?: number) => number
  saveResponses: (responses: QuestionnaireResponseEvent[]) => void
  saveSupportChanges: (events: SupportChangeEvent[]) => void
  saveWithdrawalExperienced: (event: WithdrawalExperiencedEvent) => void
  ensureRecordingSync: (participantId: string, sessionId: number) => RecordingSyncEvent
  acknowledgeRecordingSync: (eventId: string) => void
  resetForTests: () => void
}

export const useMicroSurveyStore = create<MicroSurveyStore>()(persist((set, get) => ({
  responses: [],
  supportChanges: [],
  presentations: {},
  withdrawalExperiencedEvents: [],
  recordingSyncEvents: [],
  acknowledgedRecordingSyncIds: [],

  markPresented: (eventId, timestamp = Date.now()) => {
    const existing = get().presentations[eventId]
    if (existing != null) return existing
    set((state) => ({ presentations: { ...state.presentations, [eventId]: timestamp } }))
    return timestamp
  },

  saveResponses: (responses) => set((state) => {
    const existing = new Set(state.responses.map((event) => event.eventId))
    return { responses: [...state.responses, ...responses.filter((event) => !existing.has(event.eventId))] }
  }),

  saveSupportChanges: (events) => set((state) => {
    const existing = new Set(state.supportChanges.map((event) => event.eventId))
    return {
      supportChanges: [
        ...state.supportChanges,
        ...events.filter((event) => !existing.has(event.eventId)),
      ],
    }
  }),

  saveWithdrawalExperienced: (event) => set((state) => ({
    withdrawalExperiencedEvents: state.withdrawalExperiencedEvents.some(
      (item) => item.eventId === event.eventId,
    ) ? state.withdrawalExperiencedEvents : [...state.withdrawalExperiencedEvents, event],
  })),

  ensureRecordingSync: (participantId, sessionId) => {
    const eventId = `recording-sync:${participantId}:${sessionId}`
    const existing = get().recordingSyncEvents.find((event) => event.eventId === eventId)
    if (existing) return existing
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    let visibleCode = ''
    for (let index = 0; index < 4; index += 1) {
      visibleCode += alphabet[Math.floor(Math.random() * alphabet.length)]
    }
    const event: RecordingSyncEvent = {
      eventId, eventType: 'recording_sync', participantId, sessionId,
      timestamp: Date.now(), visibleCode,
    }
    set((state) => ({ recordingSyncEvents: [...state.recordingSyncEvents, event] }))
    return event
  },

  acknowledgeRecordingSync: (eventId) => set((state) => ({
    acknowledgedRecordingSyncIds: state.acknowledgedRecordingSyncIds.includes(eventId)
      ? state.acknowledgedRecordingSyncIds
      : [...state.acknowledgedRecordingSyncIds, eventId],
  })),

  resetForTests: () => set({ responses: [], supportChanges: [], presentations: {}, withdrawalExperiencedEvents: [], recordingSyncEvents: [], acknowledgedRecordingSyncIds: [] }),
}), {
  name: 'child-micro-survey-v1',
  version: 1,
  partialize: (state) => ({
    responses: state.responses,
    supportChanges: state.supportChanges,
    presentations: state.presentations,
    withdrawalExperiencedEvents: state.withdrawalExperiencedEvents,
    recordingSyncEvents: state.recordingSyncEvents,
    acknowledgedRecordingSyncIds: state.acknowledgedRecordingSyncIds,
  }),
}))
