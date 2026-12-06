import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import StepScaffold from '../components/StepScaffold'
import { getTutorialQuestion } from '../data/questions'
import type { AdaptiveV2Condition } from '../adaptive-v2'
import { useLearningStore } from '../store/learningStore'

export default function V2Tutorial() {
  const navigate = useNavigate()
  const condition = useLearningStore((state) => state.condition) as AdaptiveV2Condition
  const [completed, setCompleted] = useState(false)
  const question = getTutorialQuestion()
  if (completed) {
    return (
      <div className="app-page py-6"><div className="app-container app-card p-6 text-center">
        <h1 className="text-l1 text-[#2D5E30]">🎉 已熟悉三步答题流程</h1>
        <button className="app-btn-primary mt-5 px-5 py-3" onClick={() => navigate('/home')}>进入主页</button>
      </div></div>
    )
  }
  return (
    <div className="app-page py-4">
      <div className="app-container space-y-4">
        <div className="rounded-2xl bg-[#FFF4CC] p-5">
          练习题从 Directional Support 开始，不计入正式的 V2 支持调整。如果需要，可以点击“我需要更多帮助”体验更详细的提示。
        </div>
        <StepScaffold
          question={question}
          condition={condition}
          v2SupportLevels={{ understand: 1, structure: 1, calculate: 1 }}
          onSubmit={(answers) => {
            if (answers.every((answer, index) => answer === question.correctAnswers[index])) setCompleted(true)
          }}
        />
        <button className="app-btn-outline px-4 py-2" onClick={() => navigate('/home')}>跳过练习</button>
      </div>
    </div>
  )
}
