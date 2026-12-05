import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useAdaptiveV2Store } from '../store/adaptiveV2Store'
import { useLearningStore } from '../store/learningStore'
import ChildMicroSurvey from '../components/ChildMicroSurvey'
import { buildQuestionnaireEvents, createV2SurveyContext } from '../measurement/microSurvey'
import type { SurveyAnswerInput } from '../measurement/microSurvey'
import { useMicroSurveyStore } from '../store/microSurveyStore'

export default function V2Reflection() {
  const navigate = useNavigate()
  const participantId = useLearningStore((state) => state.currentParticipantId)
  const participant = useAdaptiveV2Store((state) =>
    participantId ? state.participants[participantId] : undefined)
  const saveReflection = useAdaptiveV2Store((state) => state.saveReflection)
  const saveResponses = useMicroSurveyStore((state) => state.saveResponses)
  const withdrawals = useMicroSurveyStore((state) => state.withdrawalExperiencedEvents)
  const record = participant?.records.find((item) => item.recordId === participant.pendingRecordId)
  const [reflection, setReflection] = useState('')
  const [skipped, setSkipped] = useState(false)
  const submittedRef = useRef(false)

  if (!participantId || !record) {
    return <div className="app-page py-6"><div className="app-container">没有待完成的反思记录。</div></div>
  }

  const canSubmit = skipped || reflection.trim().length >= 10
  const submit = (surveyAnswers: SurveyAnswerInput[], reflectionSubmittedAt: number) => {
    if (!canSubmit || submittedRef.current) return
    submittedRef.current = true
    saveResponses(buildQuestionnaireEvents(
      createV2SurveyContext(record, withdrawals),
      surveyAnswers,
      reflectionSubmittedAt,
    ))
    saveReflection(participantId, {
      reflectionText: skipped ? '' : reflection.trim(),
      reflectionSkipped: skipped,
      perceivedOwnership: null,
      perceivedDifficulty: null,
      reflectionSubmittedAt,
    })
    navigate('/v2-feedback')
  }

  return (
    <div className="app-page py-4">
      <div className="app-container space-y-5">
        <h1 className="text-l1 text-[#3D2E7C]">反思一下</h1>
        <section className="app-card p-5">
          <div className="text-l3 font-semibold text-[#3D2E7C]">
            用你自己的话，说说这道题是怎么做的？
          </div>
          <textarea
            className="mt-3 min-h-[100px] w-full rounded-2xl border border-[#9F9DF3] p-3"
            value={reflection}
            disabled={skipped}
            onChange={(event) => setReflection(event.target.value)}
          />
          <button className="app-btn-outline mt-3 px-4 py-2" onClick={() => setSkipped((value) => !value)}>
            {skipped ? '返回填写' : '跳过反思'}
          </button>
        </section>
        <ChildMicroSurvey
          context={createV2SurveyContext(record, withdrawals)}
          canSubmit={canSubmit}
          onSubmit={submit}
        />
      </div>
    </div>
  )
}
