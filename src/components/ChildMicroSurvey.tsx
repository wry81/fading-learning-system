import { useRef, useState } from 'react'

import {
  COGNITIVE_STAGES,
  STAGE_LABELS,
  questionnaireEventId,
} from '../measurement/microSurvey'
import type {
  MicroSurveyContext,
  QuestionnaireQuestionId,
  SurveyAnswerInput,
} from '../measurement/microSurvey'
import { useMicroSurveyStore } from '../store/microSurveyStore'
import type { CognitiveStage } from '../adaptive-v2'
import {
  AI_CONTRIBUTION_OPTIONS,
  DIFFICULTY_OPTIONS,
  NO_AI_CONTRIBUTION_OPTIONS,
  POST_FADE_OPTIONS,
} from '../measurement/surveyOptions'
import type { SurveyOption } from '../measurement/surveyOptions'

type SelectedAnswer = { code: string; value: number } | { skipped: true }
type Answers = Partial<Record<string, SelectedAnswer>>

function answerKey(questionId: QuestionnaireQuestionId, stage: CognitiveStage) {
  return `${questionId}:${stage}`
}

function SurveyRow({
  label,
  options,
  selected,
  onSelect,
  onSkip,
}: {
  label: string
  options: SurveyOption[]
  selected: SelectedAnswer | undefined
  onSelect: (option: SurveyOption) => void
  onSkip: () => void
}) {
  return (
    <div className="border-t border-[#E3E1F2] py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div className="mb-3 text-l3 font-medium text-[#3D2E7C]">{label}</div>
      <div className="grid gap-2 sm:grid-cols-5">
        {options.map((option) => {
          const active = selected != null && 'code' in selected && selected.code === option.code
          return (
            <button
              key={option.code}
              type="button"
              aria-pressed={active}
              className={[
                'min-h-[92px] rounded-2xl border-2 px-3 py-3 text-left text-l4 transition',
                active
                  ? 'border-[#6353AC] bg-[#9F9DF3]/30 text-[#3D2E7C]'
                  : 'border-[#C8C9E8] bg-white text-[#6353AC] hover:border-[#9F9DF3]',
              ].join(' ')}
              onClick={() => onSelect(option)}
            >
              <span className="mb-1 block text-l2 font-bold">{option.value}</span>
              <span className="leading-snug">{option.label}</span>
            </button>
          )
        })}
      </div>
      <button
        type="button"
        className={[
          'mt-2 rounded-xl px-3 py-2 text-l4 underline',
          selected && 'skipped' in selected ? 'bg-[#D5D6F2] text-[#3D2E7C]' : 'text-[#6353AC]',
        ].join(' ')}
        onClick={onSkip}
      >
        暂时不回答
      </button>
    </div>
  )
}

export default function ChildMicroSurvey({
  context,
  canSubmit,
  submitLabel = '提交并继续',
  onSubmit,
}: {
  context: MicroSurveyContext
  canSubmit: boolean
  submitLabel?: string
  onSubmit: (answers: SurveyAnswerInput[], submittedAt: number) => void
}) {
  const markPresented = useMicroSurveyStore((state) => state.markPresented)
  const submittedRef = useRef(false)
  const expected = [
    ...COGNITIVE_STAGES.flatMap((stage) => [
      { questionId: 'Q1_STAGE_CONTRIBUTION' as const, stage },
      { questionId: 'Q2_STAGE_DIFFICULTY' as const, stage },
    ]),
    ...context.postFade.map(({ stage }) => ({
      questionId: 'Q3_POST_FADE_CONFIDENCE' as const,
      stage,
    })),
  ]
  const [presentedAt] = useState(() => Object.fromEntries(expected.map(({ questionId, stage }) => {
    const eventId = questionnaireEventId(context, questionId, stage)
    return [answerKey(questionId, stage), markPresented(eventId)]
  })) as Record<string, number>)
  const [answers, setAnswers] = useState<Answers>({})

  const select = (questionId: QuestionnaireQuestionId, stage: CognitiveStage, value: SelectedAnswer) => {
    setAnswers((current) => ({ ...current, [answerKey(questionId, stage)]: value }))
  }
  const allAnswered = expected.every(({ questionId, stage }) => answers[answerKey(questionId, stage)] != null)
  const contributionOptions = context.condition === 'no_ai'
    ? NO_AI_CONTRIBUTION_OPTIONS
    : AI_CONTRIBUTION_OPTIONS

  const submit = () => {
    if (!canSubmit || !allAnswered || submittedRef.current) return
    submittedRef.current = true
    const submittedAt = Date.now()
    onSubmit(expected.map(({ questionId, stage }) => {
      const key = answerKey(questionId, stage)
      const answer = answers[key]!
      return {
        questionId,
        stage,
        responseCode: 'skipped' in answer ? '' : answer.code,
        responseValue: 'skipped' in answer ? null : answer.value,
        skipped: 'skipped' in answer,
        presentedAt: presentedAt[key]!,
      }
    }), submittedAt)
  }

  return (
    <>
      <section className="app-card p-5">
        <h2 className="text-l2 text-[#3D2E7C]">
          {context.condition === 'no_ai'
            ? '这道题的每一步，你觉得自己完成得怎么样？'
            : '这道题的每一步，有多少是你自己想出来的？'}
        </h2>
        <div className="mt-4">
          {COGNITIVE_STAGES.map((stage) => (
            <SurveyRow
              key={`q1-${stage}`}
              label={STAGE_LABELS[stage].contribution}
              options={contributionOptions}
              selected={answers[answerKey('Q1_STAGE_CONTRIBUTION', stage)]}
              onSelect={(option) => select('Q1_STAGE_CONTRIBUTION', stage, option)}
              onSkip={() => select('Q1_STAGE_CONTRIBUTION', stage, { skipped: true })}
            />
          ))}
        </div>
      </section>

      <section className="app-card p-5">
        <h2 className="text-l2 text-[#3D2E7C]">这道题的每一步，对你来说有多难？</h2>
        <div className="mt-4">
          {COGNITIVE_STAGES.map((stage) => (
            <SurveyRow
              key={`q2-${stage}`}
              label={STAGE_LABELS[stage].difficulty}
              options={DIFFICULTY_OPTIONS}
              selected={answers[answerKey('Q2_STAGE_DIFFICULTY', stage)]}
              onSelect={(option) => select('Q2_STAGE_DIFFICULTY', stage, option)}
              onSkip={() => select('Q2_STAGE_DIFFICULTY', stage, { skipped: true })}
            />
          ))}
        </div>
      </section>

      {context.postFade.map((fade) => (
        <section key={`q3-${fade.stage}`} className="app-card p-5">
          <h2 className="text-l2 text-[#3D2E7C]">
            刚才在{STAGE_LABELS[fade.stage].fade}，帮助比之前少了。你觉得自己完成得怎么样？
          </h2>
          <div className="mt-4">
            <SurveyRow
              label="请选择最符合你感觉的一项"
              options={POST_FADE_OPTIONS}
              selected={answers[answerKey('Q3_POST_FADE_CONFIDENCE', fade.stage)]}
              onSelect={(option) => select('Q3_POST_FADE_CONFIDENCE', fade.stage, option)}
              onSkip={() => select('Q3_POST_FADE_CONFIDENCE', fade.stage, { skipped: true })}
            />
          </div>
        </section>
      ))}

      <div className="flex justify-end">
        <button
          type="button"
          className="app-btn-primary px-6 py-3 disabled:opacity-50"
          disabled={!canSubmit || !allAnswered}
          onClick={submit}
        >
          {submitLabel}
        </button>
      </div>
    </>
  )
}
