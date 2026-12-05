import { useEffect } from 'react'

import { useLearningStore } from '../store/learningStore'
import { useMicroSurveyStore } from '../store/microSurveyStore'

const RECORDING_SYNC_ENABLED = import.meta.env.VITE_RECORDING_SYNC_ENABLED !== 'false'

export default function RecordingSyncGate() {
  const participantId = useLearningStore((state) => state.currentParticipantId)
  const sessionId = useLearningStore((state) => state.sessionStartTime)
  const ensure = useMicroSurveyStore((state) => state.ensureRecordingSync)
  const acknowledge = useMicroSurveyStore((state) => state.acknowledgeRecordingSync)
  const acknowledged = useMicroSurveyStore((state) => state.acknowledgedRecordingSyncIds)
  const syncEvent = useMicroSurveyStore((state) => state.recordingSyncEvents.find(
    (event) => event.participantId === participantId && event.sessionId === sessionId,
  ))

  useEffect(() => {
    if (!RECORDING_SYNC_ENABLED || !participantId || sessionId == null) return
    ensure(participantId, sessionId)
  }, [ensure, participantId, sessionId])

  if (!RECORDING_SYNC_ENABLED || !syncEvent || acknowledged.includes(syncEvent.eventId)) return null
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#3D2E7C]/45 p-4">
      <div className="app-card w-full max-w-md p-6 text-center">
        <div className="text-l2 text-[#3D2E7C]">实验同步码</div>
        <div className="my-6 text-5xl font-bold tracking-[0.3em] text-[#6353AC]" aria-label="实验同步码">
          {syncEvent.visibleCode}
        </div>
        <p className="text-l4 text-[#6353AC]">请让实验员确认摄像设备已经拍到这个代码。</p>
        <button className="app-btn-primary mt-6 px-6 py-3" onClick={() => acknowledge(syncEvent.eventId)}>
          继续实验
        </button>
      </div>
    </div>
  )
}
