import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

import { E_FIXED_FADING_CONFIG } from '../adaptive-v2'
import type { AdaptiveV2Condition } from '../adaptive-v2'
import { useAdaptiveV2Store } from '../store/adaptiveV2Store'
import { useLearningStore } from '../store/learningStore'

export default function V2Home() {
  const navigate = useNavigate()
  const participantId = useLearningStore((state) => state.currentParticipantId)
  const condition = useLearningStore((state) => state.condition) as AdaptiveV2Condition
  const sessionId = useLearningStore((state) => state.sessionStartTime)
  const initializeParticipant = useAdaptiveV2Store((state) => state.initializeParticipant)
  const participant = useAdaptiveV2Store((state) =>
    participantId ? state.participants[participantId] : undefined)

  useEffect(() => {
    if (participantId) initializeParticipant(participantId, condition, sessionId ?? undefined)
  }, [condition, initializeParticipant, participantId, sessionId])

  const blocked = condition === 'fixed_fading' && !E_FIXED_FADING_CONFIG.isFrozen
  return (
    <div className="app-page py-6">
      <div className="app-container space-y-5">
        <header className="app-card bg-[#FF9BB3] p-5 text-white">
          <h1 className="text-l1">你好，参与者 {participantId}</h1>
          <p className="mt-2">{condition === 'adaptive_v2' ? 'D 组 · Adaptive Fading V2' : 'E 组 · Fixed Fading'}</p>
        </header>
        {participant ? (
          <section className="app-card p-5">
            <h2 className="text-l2 text-[#3D2E7C]">三个阶段的当前基础支持</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>Understand：L{participant.learnerState.stages.understand.baselineSupportLevel}</div>
              <div>Structure：L{participant.learnerState.stages.structure.baselineSupportLevel}</div>
              <div>Calculate：L{participant.learnerState.stages.calculate.baselineSupportLevel}</div>
            </div>
            <div className="mt-3 text-l4 text-[#6353AC]">已完成 {participant.records.length} / 8 题</div>
          </section>
        ) : null}
        {blocked ? (
          <section className="rounded-2xl border border-[#FFD93D] bg-[#FFF4CC] p-5 text-[#6353AC]">
            E 组固定渐退配置尚未冻结，因此正式学习入口已禁用。
          </section>
        ) : null}
        <button
          className="app-btn-primary w-full px-5 py-3"
          disabled={blocked}
          onClick={() => navigate('/learning')}
        >
          {participant?.records.length ? '继续学习' : '开始学习'}
        </button>
      </div>
    </div>
  )
}
