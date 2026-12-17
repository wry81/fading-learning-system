import { useRef } from 'react'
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
  const saveResponses = useMicroSurveyStore((state) => state.saveResponses)
  const withdrawals = useMicroSurveyStore((state) => state.withdrawalExperiencedEvents)
  const record = participant?.records.find((item) => item.recordId === participant.pendingRecordId)
  const submittedRef = useRef(false)

  if (!participantId || !record) {
    return <div className="app-page py-6"><div className="app-container">没有待完成的反思记录。</div></div>
  }

  const submit = (surveyAnswers: SurveyAnswerInput[], submittedAt: number) => {
    if (submittedRef.current) return
    submittedRef.current = true
    saveResponses(buildQuestionnaireEvents(
      createV2SurveyContext(record, withdrawals),
      surveyAnswers,
      submittedAt,
    ))
    navigate('/v2-feedback')
  }

  return (
    <div className="app-page py-4">
      <div className="app-container space-y-5">
        <h1 className="text-l1 text-[#3D2E7C]">完成本题问卷</h1>
        <ChildMicroSurvey
          context={createV2SurveyContext(record, withdrawals)}
          canSubmit
          onSubmit={submit}
        />
      </div>
    </div>
  )
}
