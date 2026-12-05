import { useNavigate } from 'react-router-dom'

import { experimentQuestions } from '../data/questions'
import { useAdaptiveV2Store } from '../store/adaptiveV2Store'
import { useLearningStore } from '../store/learningStore'

export default function V2Feedback() {
  const navigate = useNavigate()
  const participantId = useLearningStore((state) => state.currentParticipantId)
  const participant = useAdaptiveV2Store((state) =>
    participantId ? state.participants[participantId] : undefined)
  const advanceProblem = useAdaptiveV2Store((state) => state.advanceProblem)
  const questions = experimentQuestions('倍数份数关系')
  const record = participant?.records.at(-1)
  const question = questions.find((item) => item.id === record?.problemId)

  if (!participantId || !participant || !record) {
    return <div className="app-page py-6"><div className="app-container">没有可显示的题目记录。</div></div>
  }

  const continueLearning = () => {
    advanceProblem(participantId, questions.length)
    if (participant.currentQuestionIndex + 1 >= questions.length) navigate('/v2-completion')
    else navigate('/learning')
  }

  return (
    <div className="app-page py-4">
      <div className="app-container space-y-5">
        <h1 className="text-l1 text-[#3D2E7C]">本题总结</h1>
        <section className="app-card p-5">
          <div className={record.isCorrect ? 'text-l2 text-[#2D5E30]' : 'text-l2 text-[#8B2040]'}>
            {record.isCorrect ? '回答正确 ✅' : '回答错误 💪'}
          </div>
          <div className="mt-4 text-l3">{question?.content}</div>
          <div className="mt-4 font-semibold">
            正确答案：{record.correctAnswers.join('，')}
          </div>
        </section>
        <section className="app-card p-5">
          <div className="text-l2 text-[#3D2E7C]">下一题支持等级</div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <span>Understand：L{record.nextSupportLevels.understand}</span>
            <span>Structure：L{record.nextSupportLevels.structure}</span>
            <span>Calculate：L{record.nextSupportLevels.calculate}</span>
          </div>
        </section>
        <button className="app-btn-primary px-5 py-3" onClick={continueLearning}>继续学习</button>
      </div>
    </div>
  )
}
