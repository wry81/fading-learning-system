import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import StepScaffold from '../components/StepScaffold'
import { useLanguage } from '../i18n'
import { getTutorialQuestion } from '../data/questions'
import { useLearningStore } from '../store/learningStore'
import type { FadingStage, StudyCondition } from '../types'

const TUTORIAL_STAGE: Record<StudyCondition, FadingStage> = {
  fading: 'partial',
  fixed: 'full_support',
  no_ai: 'none',
  adaptive_v2: 'full_support',
  fixed_fading: 'full_support',
}

export default function Tutorial() {
  const { isEnglish } = useLanguage()
  const navigate = useNavigate()
  const tutorialQuestion = useMemo(() => getTutorialQuestion(), [])
  const condition = useLearningStore((state) => state.condition) ?? 'fading'
  const tutorialStage = TUTORIAL_STAGE[condition]

  const [scaffoldKey, setScaffoldKey] = useState(0)
  const [completed, setCompleted] = useState(false)
  const [lastWrong, setLastWrong] = useState(false)

  const handleSubmit = (answers: number[]) => {
    if (answers.every((answer, index) => answer === tutorialQuestion.correctAnswers[index])) {
      setLastWrong(false)
      setCompleted(true)
      return
    }
    setLastWrong(true)
    setScaffoldKey((k) => k + 1)
  }

  if (completed) {
    return (
      <div className="app-page py-4">
        <div className="app-container">
          <div className="rounded-2xl border border-[#C9EBCA] bg-[#C9EBCA] p-6 text-center">
            <div className="text-l2 font-semibold text-[#2D5E30]">
              {isEnglish ? '🎉 Great! You know how to use the three steps!' : '🎉 很棒！你已经掌握答题步骤了！'}
            </div>
            <p className="mt-2 text-l3 text-[#2D5E30]">{isEnglish ? 'Now begin the formal practice.' : '现在开始正式练习吧'}</p>
            <button
              type="button"
              className="app-btn-primary mt-5 px-5 py-2.5"
              onClick={() => navigate('/home')}
            >
              {isEnglish ? 'Start formal practice →' : '开始正式练习 →'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="app-page py-4">
      <div className="app-container space-y-4">
        <header className="rounded-2xl border border-[#FFD93D] bg-[#FFF4CC] p-5">
          <h1 className="text-l1 text-[#3D2E7C]">{isEnglish ? '📖 Practice first' : '📖 先来练习一下'}</h1>
          <p className="mt-2 text-l3 leading-relaxed text-[#6353AC]">
            {isEnglish ? 'Try one practice problem to learn the steps. It is not included in the formal study.' : '做一道练习题，熟悉答题步骤，练习题不计入正式实验'}
          </p>
        </header>

        {condition === 'fading' ? (
          <div className="rounded-2xl border border-[#FFD93D] bg-[#FFF9E6] px-4 py-3 text-l3 text-[#6353AC]">
            {isEnglish ? '💡 This practice starts with Procedural Support. Tap “I need more help” if you need stronger support.' : '💡 本次练习从部分提示开始；如果觉得提示不够，可以点击“我需要更多提示”体验获得更多帮助。'}
          </div>
        ) : null}

        {condition === 'fixed' ? (
          <div className="rounded-2xl border border-[#FFD93D] bg-[#FFF9E6] px-4 py-3 text-l3 text-[#6353AC]">
            {isEnglish ? '💡 Follow the steps. The system will provide full guidance.' : '💡 按照步骤一步一步来，系统会提供完整提示。'}
          </div>
        ) : null}

        <StepScaffold
          key={scaffoldKey}
          question={tutorialQuestion}
          condition={condition}
          forcedFadingStage={tutorialStage}
          onSubmit={handleSubmit}
        />

        {lastWrong ? (
          <div className="rounded-2xl bg-[#FF9BB3]/40 px-4 py-3 text-l3 font-semibold text-[#8B2040]">
            {isEnglish ? 'That answer is not correct yet. Try again! 💪' : '答案不对，再试一次 💪'}
          </div>
        ) : null}

        <div className="pt-2 text-center">
          <button
            type="button"
            className="text-l4 text-[#6353AC]/70 underline-offset-2 hover:underline"
            onClick={() => navigate('/home')}
          >
            {isEnglish ? 'Skip practice and begin →' : '跳过练习，直接开始 →'}
          </button>
        </div>
      </div>
    </div>
  )
}
