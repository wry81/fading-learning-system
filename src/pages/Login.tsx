import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { detectCondition, useParticipantStore } from '../store/participantStore'
import { useLanguage } from '../i18n'
import { useLearningStore } from '../store/learningStore'
import { useAdaptiveV2Store } from '../store/adaptiveV2Store'
import { persistCurrentSession } from '../utils/sessionPersistence'
import type { StudyCondition } from '../types'

function formatDate(iso: string, locale: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(locale)
}

function ConditionBadge({ condition, isEnglish }: { condition: StudyCondition; isEnglish: boolean }) {
  const meta = {
    fading: {
      label: isEnglish ? 'Legacy Condition: Adaptive AI Scaffolding' : '旧版 A 组：AI自适应脚手架',
      cls: 'bg-[#FF9BB3]/40 text-[#3D2E7C]',
    },
    fixed: {
      label: isEnglish ? 'Condition C: Continuous Full Support' : 'C 组：连续全力辅助',
      cls: 'bg-[#C9EBCA] text-[#2D5E30]',
    },
    no_ai: {
      label: isEnglish ? 'Condition D: No AI Support' : 'D 组：无 AI 辅助',
      cls: 'bg-[#D5D6F2] text-[#6353AC]',
    },
    adaptive_v2: {
      label: isEnglish ? 'Condition A: Adaptive Fading' : 'A 组：Adaptive Fading',
      cls: 'bg-[#FFD93D]/40 text-[#3D2E7C]',
    },
    fixed_fading: {
      label: isEnglish ? 'Condition B: Fixed Fading' : 'B 组：Fixed Fading',
      cls: 'bg-[#B8E4FF] text-[#3D2E7C]',
    },
  }[condition]

  return (
    <div className="pt-1">
      <span className={['inline-flex rounded-full px-3 py-1 text-l3 font-semibold', meta.cls].join(' ')}>
        {meta.label}
      </span>
    </div>
  )
}

export default function Login() {
  const { isEnglish, setLanguage } = useLanguage()
  const isResearcher =
    new URLSearchParams(window.location.search).get('researcher') === 'true'

  const navigate = useNavigate()
  const participants = useParticipantStore((s) => s.participants)
  const getParticipant = useParticipantStore((s) => s.getParticipant)
  const createParticipant = useParticipantStore((s) => s.createParticipant)
  const exportAllDataFromStore = useParticipantStore((s) => s.exportAllData)

  const setCurrentParticipantId = useLearningStore((s) => s.setCurrentParticipantId)
  const setCondition = useLearningStore((s) => s.setCondition)
  const startLearningSession = useLearningStore((s) => s.startSession)
  const initBKT = useLearningStore((s) => s.initBKT)
  const restoreFromSession = useLearningStore((s) => s.restoreFromSession)
  const initializeV2Participant = useAdaptiveV2Store((s) => s.initializeParticipant)
  const exportAllV2Data = useAdaptiveV2Store((s) => s.exportAllV2Data)

  const [participantId, setParticipantId] = useState('')
  const trimmedId = participantId.trim()

  const validationError = useMemo(() => {
    if (!trimmedId) return isEnglish ? 'Enter a participant ID' : '请输入参与者编号'
    if (getParticipant(trimmedId)) return isEnglish ? 'This participant ID already exists' : '该参与者编号已存在'
    return null
  }, [trimmedId, getParticipant, isEnglish])

  const startNew = () => {
    if (validationError) return
    const p = createParticipant(trimmedId)
    setCurrentParticipantId(p.id)
    setCondition(p.condition)
    if (p.condition === 'adaptive_v2' || p.condition === 'fixed_fading') {
      initializeV2Participant(p.id, p.condition)
      persistCurrentSession()
      navigate('/tutorial')
      return
    }
    initBKT(0)
    startLearningSession()
    persistCurrentSession()
    navigate('/tutorial')
  }

  const startReturning = (id: string) => {
    const p = getParticipant(id)
    const activeState = useLearningStore.getState()
    if (p) {
      setCondition(p.condition)
      if (p.condition === 'adaptive_v2' || p.condition === 'fixed_fading') {
        initializeV2Participant(p.id, p.condition)
        setCurrentParticipantId(id)
        persistCurrentSession()
        navigate('/home')
        return
      }
      const isCurrentInterruptedSession =
        activeState.currentParticipantId === id && activeState.sessionStartTime != null
      if (isCurrentInterruptedSession) {
        activeState.setCurrentQuestionIndex(
          Math.max(activeState.currentQuestionIndex, activeState.questionHistory.length),
        )
      } else {
        const latestSession = p.sessions.at(-1) ?? null
        if (latestSession) {
          restoreFromSession(latestSession)
        } else {
          startLearningSession()
        }
      }
    }
    setCurrentParticipantId(id)
    persistCurrentSession()
    navigate('/home')
  }

  const exportAllData = () => {
    exportAllDataFromStore()
  }

  return (
    <div className="app-page min-h-screen">
      <div className={`app-container space-y-8 py-4 ${isResearcher ? 'pb-24' : 'pb-6'}`}>
        <header className="space-y-2">
          <h1 className="text-l1 text-[#3D2E7C]">Fading Learning System</h1>
          <button type="button" className="text-l4 text-[#6353AC] underline" onClick={() => setLanguage(isEnglish ? 'zh' : 'en')}>
            {isEnglish ? '中文版' : 'English version'}
          </button>
        </header>

        <section className="app-card p-5">

          <div className="mt-4 space-y-2">
            <label className="block text-l3 font-medium text-[#3D2E7C]">
              {isEnglish ? 'Participant ID' : '参与者编号'}
            </label>
            <input
              className="w-full rounded-2xl border border-[#9F9DF3] px-3 py-2 text-l3 text-[#3D2E7C] outline-none transition placeholder:text-[#BABABA] focus:border-[#6353AC] focus:ring-2 focus:ring-[#9F9DF3]/30"
              placeholder={isEnglish ? 'e.g., A1 or B1' : '如：A1、B1'}
              value={participantId}
              onChange={(e) => setParticipantId(e.target.value)}
            />
            {trimmedId ? <ConditionBadge condition={detectCondition(trimmedId)} isEnglish={isEnglish} /> : null}
            {validationError ? (
              <div className="text-l4 text-[#BABABA]">{validationError}</div>
            ) : (
              <div className="text-l4 text-[#6353AC]">{isEnglish ? 'Create a unique participant ID' : '编号可自定义，但不可重复'}</div>
            )}
          </div>

          <div className="mt-4">
            <button
              type="button"
              className="app-btn-primary px-5 py-2.5 disabled:opacity-50"
              disabled={!!validationError}
              onClick={startNew}
            >
              {isEnglish ? 'Start' : '开始实验'}
            </button>
          </div>
        </section>

        <section className="app-card p-5 bg-[#9F9DF3]">
          <h2 className="text-l2 text-[#FFFFFF]">{isEnglish ? 'Existing participants' : '已有参与者'}</h2>
          <p className="mt-1 text-l4 text-[#EAE8FF]">{isEnglish ? 'Select a participant to continue' : '选择参与者编号继续实验'}</p>

          <div className="mt-4 space-y-2">
            {participants.length === 0 ? (
              <div className="app-card p-4 text-l4 text-[#6353AC]">{isEnglish ? 'No records yet' : '暂无记录'}</div>
            ) : (
              participants.map((p) => {
                const lastSession =
                  p.sessions.length > 0 ? p.sessions[p.sessions.length - 1]!.date : null
                return (
                  <div
                    key={p.id}
                    className="app-card flex flex-wrap items-center justify-between gap-3 p-4 transition-colors hover:bg-[#D5D6F2]"
                  >
                    <div className="min-w-0">
                      <div className="text-l3 font-semibold text-[#3D2E7C]">
                        {isEnglish ? 'Participant' : '参与者'} #{p.id}
                      </div>
                      <div className="mt-0.5 text-l4 text-[#6353AC]">
                        {isEnglish ? 'Last session: ' : '最近一次：'}{lastSession ? formatDate(lastSession, isEnglish ? 'en-US' : 'zh-CN') : '—'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="app-btn-primary px-4 py-2"
                      onClick={() => startReturning(p.id)}
                    >
                      {isEnglish ? 'Continue' : '继续'}
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </section>
      </div>

      {isResearcher && (
        <div className="researcher-tools-bar fixed inset-x-0 bottom-0 border-t border-[#C8C9E8] bg-[#D5D6F2]/95 backdrop-blur">
          <div className="app-container flex items-center justify-between gap-3 py-3">
            <div className="text-l4 text-[#6353AC]">{isEnglish ? 'Researcher tools' : '研究者工具'}</div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="app-btn-dark px-4 py-2" onClick={exportAllData}>
                {isEnglish ? 'Export C–D and legacy data' : '导出 C–D 组及旧版数据'}
              </button>
              <button type="button" className="app-btn-dark px-4 py-2" onClick={exportAllV2Data}>
                {isEnglish ? 'Export A–B fading data' : '导出 A–B 渐退组数据'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
