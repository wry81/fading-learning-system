import { useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useLearningStore } from '../store/learningStore'
import { questions } from '../data/questions'
import { questionText, useLanguage } from '../i18n'
import type { AnswerRecord } from '../types'
import { persistCurrentSession } from '../utils/sessionPersistence'
import ChildMicroSurvey from '../components/ChildMicroSurvey'
import { buildQuestionnaireEvents, createLegacySurveyContext } from '../measurement/microSurvey'
import type { SurveyAnswerInput } from '../measurement/microSurvey'
import { useMicroSurveyStore } from '../store/microSurveyStore'

const REFLECTION_PROMPT =
  '用你自己的话，给旁边的同学讲讲这道题是怎么做的？'

type ReflectionRouteState = {
  questionContent?: string
  isCorrect?: boolean
  correctAnswer?: string
  subject?: string
  answerRecord?: AnswerRecord
}

export default function Reflection() {
  const { isEnglish, language } = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()
  const state = (location.state as ReflectionRouteState | null) ?? null
  const pendingAnswerRecord = useLearningStore((s) => s.pendingAnswerRecord)
  const addAnswerRecord = useLearningStore((s) => s.addAnswerRecord)
  const setPendingAnswerRecord = useLearningStore((s) => s.setPendingAnswerRecord)
  const saveResponses = useMicroSurveyStore((s) => s.saveResponses)
  const answerRecord = state?.answerRecord ?? pendingAnswerRecord
  const sourceQuestion = questions.find((question) => question.id === answerRecord?.questionId)
  const localizedQuestion = sourceQuestion ? questionText(sourceQuestion, language) : null

  const [reflection, setReflection] = useState('')
  const [reflectionSkipped, setReflectionSkipped] = useState(false)
  const submittedRef = useRef(false)

  const questionContent =
    state?.questionContent ??
    localizedQuestion?.content ??
    answerRecord?.questionContent ??
    (isEnglish ? 'Problem information is unavailable. Please return and try again.' : '未获取到题目信息，请返回学习页面重新作答。')
  const isCorrect = state?.isCorrect ?? answerRecord?.isCorrect ?? false
  const correctAnswer =
    state?.correctAnswer ??
    (sourceQuestion && localizedQuestion
      ? sourceQuestion.correctAnswers
          .map((answer, index) => isEnglish
            ? `${localizedQuestion.answerLabels[index]}: ${answer} ${localizedQuestion.unit}`
            : `${sourceQuestion.answerLabels[index]}：${answer}${sourceQuestion.answerUnits[index]}`)
          .join(isEnglish ? '; ' : '；')
      : answerRecord?.correctAnswers.join(', ')) ??
    (isEnglish ? 'Unknown' : '未知')
  const subject = state?.subject ?? localizedQuestion?.subject ?? answerRecord?.subject

  const canSubmit =
    answerRecord != null &&
    (reflectionSkipped || reflection.trim().length >= 10)

  const submitPostProblem = (surveyAnswers: SurveyAnswerInput[], reflectionSubmittedAt: number) => {
    if (!canSubmit || submittedRef.current || !answerRecord) return
    submittedRef.current = true
    const surveyContext = createLegacySurveyContext(answerRecord)
    saveResponses(buildQuestionnaireEvents(surveyContext, surveyAnswers, reflectionSubmittedAt))
    addAnswerRecord({
      ...answerRecord,
      reflectionText: reflectionSkipped ? '' : reflection.trim(),
      reflectionSkipped,
      reflectionSubmittedAt,
      perceivedOwnership: null,
      perceivedDifficulty: null,
    })
    setPendingAnswerRecord(null)
    persistCurrentSession()
    navigate('/feedback', {
      state: { questionContent, isCorrect, correctAnswer },
    })
  }

  return (
    <div className="app-page py-4">
      <div className="app-container space-y-6">
        <header className="space-y-1">
          <h1 className="text-l1 text-[#3D2E7C]">{isEnglish ? 'Reflect' : '反思一下'}</h1>
          <p className="text-l4 text-[#6353AC]">{isEnglish ? 'Answer the questions below to reflect on your learning.' : '回答以下问题，帮助你巩固刚才的学习'}</p>
        </header>

        <section className="app-card p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#D5D6F2] px-3 py-1 text-l3 font-medium text-[#3D2E7C]">
              {subject ?? (isEnglish ? 'Previous problem' : '刚才的题目')}
            </span>
            <span className={[
              'rounded-full px-3 py-1 text-l3 font-semibold',
              isCorrect ? 'bg-[#C9EBCA] text-[#2D5E30]' : 'bg-[#FF9BB3]/50 text-[#8B2040]',
            ].join(' ')}>
              {isEnglish ? (isCorrect ? 'Correct ✅' : 'Incorrect') : (isCorrect ? '回答正确 ✅' : '回答错误')}
            </span>
          </div>
          <div className="space-y-4 text-l3 leading-relaxed text-[#3D2E7C]">
            <div>
              <div className="mb-1 text-l4 font-medium text-[#6353AC]">{isEnglish ? 'Problem' : '原题'}</div>
              <div className="text-question">{questionContent}</div>
            </div>
            <div>
              <div className="mb-1 text-l4 font-medium text-[#6353AC]">{isEnglish ? 'Correct answer' : '正确答案'}</div>
              <div className="font-semibold">{correctAnswer}</div>
            </div>
          </div>
        </section>

        <section className="app-card p-5">
          <div className="mb-3 text-l3 font-semibold leading-relaxed text-[#3D2E7C]">
            {isEnglish ? 'Explain in your own words how you solved this problem.' : REFLECTION_PROMPT}
          </div>
          <textarea
            className="min-h-[96px] w-full resize-y rounded-2xl border border-[#9F9DF3] px-3 py-2 text-l3 text-[#3D2E7C] outline-none transition placeholder:text-[#6353AC] focus:border-[#6353AC] focus:ring-2 focus:ring-[#9F9DF3]/30 disabled:bg-[#F3F2FA]"
            rows={3}
            placeholder={isEnglish ? 'Explain your steps as if you were helping a classmate...' : '就像在给同学解释一样，说说你的解题步骤...'}
            value={reflection}
            disabled={reflectionSkipped}
            onChange={(event) => {
              setReflection(event.target.value)
              setReflectionSkipped(false)
            }}
          />
          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="text-l4 text-[#6353AC]">
              {isEnglish ? (reflectionSkipped ? 'Reflection skipped' : 'You may use voice input') : (reflectionSkipped ? '已选择跳过反思' : '可以使用语音输入哦')}
            </div>
            <button
              type="button"
              className="app-btn-outline px-4 py-2"
              onClick={() => {
                setReflection('')
                setReflectionSkipped((value) => !value)
              }}
            >
              {isEnglish ? (reflectionSkipped ? 'Write a reflection' : 'Skip reflection') : (reflectionSkipped ? '返回填写' : '跳过反思')}
            </button>
          </div>
        </section>

        {answerRecord ? (
          <ChildMicroSurvey
            context={createLegacySurveyContext(answerRecord)}
            canSubmit={canSubmit}
            submitLabel={isEnglish ? 'Submit and continue' : '提交并继续'}
            onSubmit={submitPostProblem}
          />
        ) : null}
      </div>
    </div>
  )
}
