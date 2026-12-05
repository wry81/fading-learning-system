import { useNavigate } from 'react-router-dom'

import { useAdaptiveV2Store } from '../store/adaptiveV2Store'
import { useLearningStore } from '../store/learningStore'

export default function V2Completion() {
  const navigate = useNavigate()
  const participantId = useLearningStore((state) => state.currentParticipantId)
  const participant = useAdaptiveV2Store((state) =>
    participantId ? state.participants[participantId] : undefined)
  return (
    <div className="app-page flex min-h-screen items-center justify-center py-4">
      <div className="app-container app-container--narrow space-y-5 text-center">
        <div className="text-6xl">🎉</div>
        <h1 className="text-l1 text-[#3D2E7C]">练习完成！</h1>
        <div className="app-card p-5 text-l2 text-[#3D2E7C]">
          已完成 {participant?.records.length ?? 0} 题
        </div>
        <button className="app-btn-primary w-full px-6 py-3" onClick={() => navigate('/home')}>返回主页</button>
        <button className="app-btn-outline w-full px-6 py-3" onClick={() => navigate('/')}>退出登录</button>
      </div>
    </div>
  )
}
