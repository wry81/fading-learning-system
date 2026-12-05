import { useCallback, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'

import StepScaffold from '../components/StepScaffold'
import { E_FIXED_FADING_CONFIG, recoverV2Draft } from '../adaptive-v2'
import type { AdaptiveV2Condition, StageInteractionEvent, StageSupportLevels } from '../adaptive-v2'
import { experimentQuestions } from '../data/questions'
import { useAdaptiveV2Store } from '../store/adaptiveV2Store'
import { useLearningStore } from '../store/learningStore'

const stageLabel = (level: number) => [
  'No Support', 'Directional Support', 'Procedural Support', 'Full Support',
][level] ?? 'Unknown'

export default function V2Learning() {
  const navigate = useNavigate()
  const participantId = useLearningStore((state) => state.currentParticipantId)
  const rawCondition = useLearningStore((state) => state.condition)
  const condition = rawCondition as AdaptiveV2Condition
  const sessionId = useLearningStore((state) => state.sessionStartTime)
  const initializeParticipant = useAdaptiveV2Store((state) => state.initializeParticipant)
  const participant = useAdaptiveV2Store((state) =>
    participantId ? state.participants[participantId] : undefined)
  const startProblem = useAdaptiveV2Store((state) => state.startProblem)
  const appendEvent = useAdaptiveV2Store((state) => state.appendEvent)
  const completeProblem = useAdaptiveV2Store((state) => state.completeProblem)
  const questions = useMemo(() => experimentQuestions('倍数份数关系'), [])

  useEffect(() => {
    if (!participantId || (condition !== 'adaptive_v2' && condition !== 'fixed_fading')) {
      navigate('/', { replace: true })
      return
    }
    initializeParticipant(participantId, condition, sessionId ?? undefined)
  }, [condition, initializeParticipant, navigate, participantId, sessionId])

  const question = participant && participant.currentQuestionIndex < questions.length
    ? questions[participant.currentQuestionIndex]
    : null

  const nextBaseline = useMemo<StageSupportLevels | null>(() => {
    if (!participant) return null
    if (condition === 'fixed_fading') {
      const entry = E_FIXED_FADING_CONFIG.sequence.find(
        (item) => item.problemOrder === participant.currentQuestionIndex + 1,
      )
      if (!entry) return null
      return {
        understand: entry.supportLevel,
        structure: entry.supportLevel,
        calculate: entry.supportLevel,
      }
    }
    return {
      understand: participant.learnerState.stages.understand.baselineSupportLevel,
      structure: participant.learnerState.stages.structure.baselineSupportLevel,
      calculate: participant.learnerState.stages.calculate.baselineSupportLevel,
    }
  }, [condition, participant])

  useEffect(() => {
    if (!participantId || !participant || !question || !nextBaseline) return
    if (condition === 'fixed_fading' && !E_FIXED_FADING_CONFIG.isFrozen) return
    startProblem(
      participantId,
      question.id,
      participant.currentQuestionIndex + 1,
      nextBaseline,
    )
  }, [condition, nextBaseline, participant, participantId, question, startProblem])

  useEffect(() => {
    if (participant?.pendingRecordId) navigate('/v2-reflection', { replace: true })
    if (participant?.completed) navigate('/v2-completion', { replace: true })
  }, [navigate, participant?.completed, participant?.pendingRecordId])

  const onV2Event = useCallback((event: StageInteractionEvent) => {
    if (participantId) appendEvent(participantId, event)
  }, [appendEvent, participantId])

  if (condition === 'fixed_fading' && !E_FIXED_FADING_CONFIG.isFrozen) {
    return (
      <div className="app-page py-6">
        <div className="app-container app-card p-6">
          <h1 className="text-l1 text-[#3D2E7C]">E 组固定渐退配置尚未冻结</h1>
          <p className="mt-3 text-l3 text-[#6353AC]">
            系统已识别 E 组，但未冻结的配置不能用于正式学习任务。
          </p>
          <button className="app-btn-outline mt-5 px-5 py-2.5" onClick={() => navigate('/home')}>
            返回主页
          </button>
        </div>
      </div>
    )
  }

  if (!participant || !question || !participant.activeProblem) {
    return <div className="app-page py-6"><div className="app-container">正在恢复学习状态…</div></div>
  }

  const active = participant.activeProblem
  const recovered = recoverV2Draft(active.logs, active.baselineSupportLevels)

  const handleSubmit = (answers: number[]) => {
    if (!participantId) return
    const record = completeProblem(participantId, answers, question.correctAnswers)
    if (record) navigate('/v2-reflection')
  }

  return (
    <div className="app-page py-4">
      <div className="app-container space-y-4">
        <div className="app-card p-4">
          <div className="text-l2 text-[#3D2E7C]">
            {condition === 'adaptive_v2' ? 'D 组 · Adaptive Fading V2' : 'E 组 · Fixed Fading'}
          </div>
          <div className="mt-2 grid gap-2 text-l4 sm:grid-cols-3">
            <span>Understand: {stageLabel(active.baselineSupportLevels.understand)}</span>
            <span>Structure: {stageLabel(active.baselineSupportLevels.structure)}</span>
            <span>Calculate: {stageLabel(active.baselineSupportLevels.calculate)}</span>
          </div>
        </div>
        <div className="text-l4 font-medium text-[#6353AC]">
          倍数份数关系 — 第 {participant.currentQuestionIndex + 1} 题 / 共 {questions.length} 题
        </div>
        <StepScaffold
          key={question.id}
          question={question}
          condition={condition}
          onSubmit={handleSubmit}
          v2SupportLevels={active.baselineSupportLevels}
          v2EffectiveSupportLevels={recovered.effectiveSupportLevels}
          v2InitialValues={recovered.values}
          v2InitialCheckCounts={recovered.checkCounts}
          v2SessionId={participant.sessionId}
          onV2Event={onV2Event}
        />
      </div>
    </div>
  )
}
