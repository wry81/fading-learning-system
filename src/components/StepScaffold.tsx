import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { QuestionData } from '../data/questions'
import { questionText, useLanguage } from '../i18n'
import { useLearningStore } from '../store/learningStore'
import { checkHintInputs } from '../utils/hintCheck'
import {
  EMPTY_CHECK_HINT,
  generateStep1Hint,
  generateStep1InitialFullSupport,
  generateStep2Hint,
  generateStep2InitialHint,
  generateStep3Hint,
} from '../utils/aiHints'
import { getExpectedPartCount, getPartRelationshipLabel } from '../utils/step2Formula'
import type {
  FadingStage,
  HintExposureRecord,
  ProblemTimingRecord,
  StepProcessRecord,
  StudyCondition,
  SupportEscalationRecord,
} from '../types'
import type {
  CognitiveStage,
  StageFieldSnapshot,
  StageInteractionEvent,
  StageSupportLevels,
  SupportLevel,
} from '../adaptive-v2'

export type FixedTutorialHints = { step1: string; step2: string; step3?: string }

export type StepSubmitMeta = {
  step1Escalations: number
  step2Escalations: number
  step3Escalations: number
  steps: {
    step1: StepProcessRecord
    step2: StepProcessRecord
    step3: StepProcessRecord
  }
  timing: ProblemTimingRecord
}

export type StepScaffoldProps = {
  question: QuestionData
  condition: StudyCondition
  onSubmit: (answers: number[], meta: StepSubmitMeta) => void
  forcedFadingStage?: FadingStage
  fixedHints?: FixedTutorialHints
  v2SupportLevels?: StageSupportLevels
  v2SessionId?: number
  onV2Event?: (event: StageInteractionEvent) => void
  v2InitialValues?: {
    step1: string[]
    step2: string[]
    answers: string[]
  }
  v2InitialCheckCounts?: [number, number, number]
  v2EffectiveSupportLevels?: StageSupportLevels
}

const inputClass =
  'h-10 min-w-[90px] rounded-xl border border-[#9F9DF3] bg-white px-3 text-center text-l3 text-[#2D2D2D] outline-none focus:border-[#6353AC] focus:ring-2 focus:ring-[#9F9DF3]/30'

const NO_SUPPORT_MESSAGE = '这一阶段不提供提示，请再仔细读一读题目，继续独立思考。'
const INCORRECT_CHECK_PREFIX = '还没有全部填对，请根据下面的提示再检查一下。'

const SUPPORT_TO_STAGE: Record<SupportLevel, FadingStage> = {
  0: 'none',
  1: 'minimal',
  2: 'partial',
  3: 'full_support',
}

const STAGE_TO_SUPPORT: Record<FadingStage, SupportLevel> = {
  none: 0,
  minimal: 1,
  partial: 2,
  full_support: 3,
}

const STEP_TO_COGNITIVE_STAGE: Record<1 | 2 | 3, CognitiveStage> = {
  1: 'understand',
  2: 'structure',
  3: 'calculate',
}

type V2EventInput = StageInteractionEvent extends infer Event
  ? Event extends StageInteractionEvent
    ? Omit<Event, 'eventId' | 'problemId' | 'timestamp'>
    : never
  : never

function revealedFieldIds(step: 1 | 2 | 3, stage: FadingStage): string[] {
  if (stage !== 'full_support') return []
  if (step === 1) return ['larger_quantity', 'multiplier', 'known_amount']
  if (step === 2) return ['reference_parts', 'larger_parts', 'combined_parts']
  return ['known_amount_operand', 'parts_operand', 'one_part_operand', 'factor_operand']
}

function englishHint(question: QuestionData, stage: FadingStage, step: 1 | 2 | 3): string {
  const q = questionText(question, 'en')
  const parts = question.subtype === 'sum' ? question.factor + 1 : question.factor - 1
  if (stage === 'none') return ''
  if (stage === 'minimal') {
    if (step === 1) return 'Look for how the two quantities are compared.'
    if (step === 2) return 'Try representing the two quantities using parts.'
    return 'Find the value of 1 part first, then find the other quantity. Use written calculation if mental calculation is difficult.'
  }
  if (stage === 'partial') {
    if (step === 1) return 'Identify which quantity is larger, how many times as large it is, and the given sum or difference.'
    if (step === 2) return `Think of ${q.baseLabel} as 1 part, then determine how many ${question.subtype === 'sum' ? 'parts there are altogether' : `more parts ${q.largerLabel} has`}.`
    return `Divide the given ${question.subtype === 'sum' ? 'sum by the total number of parts' : 'difference by the difference in parts'}, then multiply the value of 1 part by the number of parts. For long division, write the known quantity inside the division bracket and the number of parts outside; work from the highest place value by dividing, multiplying, subtracting, and bringing down the next digit.`
  }
  if (step === 1) return `${q.largerLabel} is ${question.factor} times as large as ${q.baseLabel}, so ${q.largerLabel} is larger. The given ${question.subtype === 'sum' ? 'sum' : 'difference'} is ${question.knownAmount} ${q.unit}.`
  if (step === 2) return `Think of ${q.baseLabel} as 1 part and ${q.largerLabel} as ${question.factor} parts. The ${question.subtype === 'sum' ? 'total' : 'difference'} is ${question.subtype === 'sum' ? `1 + ${question.factor}` : `${question.factor} - 1`} = ${parts} parts.`
  return `The ${question.knownAmount} ${q.unit} ${question.subtype === 'sum' ? 'sum' : 'difference'} corresponds to ${parts} parts. Use long division for ${question.knownAmount} ÷ ${parts}: write ${question.knownAmount} inside the division bracket and ${parts} outside, then divide, multiply, subtract, and bring down each next digit. After finding 1 part, use written multiplication by ${question.factor}, working from the ones place and carrying when needed, to find ${q.largerLabel}.`
}

function escalateStage(stage: FadingStage): FadingStage | null {
  if (stage === 'none') return 'minimal'
  if (stage === 'minimal') return 'partial'
  if (stage === 'partial') return 'full_support'
  return null
}

function firstSentenceZh(text: string): string {
  const match = text.trim().match(/^[^。！？\n]+[。！？]?/)
  return match?.[0]?.trim() ?? text.trim()
}

const elapsedSeconds = (start: number, end: number) =>
  Math.max(0, Math.round((end - start) / 1000))

function HintPanel({ loading, text }: { loading: boolean; text: string }) {
  const { isEnglish } = useLanguage()
  return (
    <div className="mt-4 min-h-[3.5rem] rounded-2xl border border-[#C8C9E8] border-l-[3px] border-l-[#9F9DF3] bg-[#D5D6F2] p-4">
      <div className="text-l2 text-[#2D2D2D]">{isEnglish ? 'Hint' : '提示'}</div>
      <div className="mt-3 whitespace-pre-wrap text-l3 text-[#2D2D2D]">
        {loading ? (isEnglish ? 'Thinking...' : 'AI思考中...') : text}
      </div>
    </div>
  )
}

function HintActions({
  canEscalate,
  loading,
  onEscalate,
  onCheck,
  checkLabel,
}: {
  canEscalate: boolean
  loading: boolean
  onEscalate: () => void
  onCheck?: () => void
  checkLabel?: string
}) {
  const { isEnglish } = useLanguage()
  if (!canEscalate && !onCheck) return null
  return (
    <div className="mt-3 flex items-center gap-3">
      {canEscalate ? (
        <button
          type="button"
          className="rounded-[20px] border border-[#9F9DF3] px-3 py-1 text-xs text-[#9F9DF3] disabled:opacity-50"
          disabled={loading}
          onClick={onEscalate}
        >
          {isEnglish ? 'I need more help ↑' : '我需要更多帮助 ↑'}
        </button>
      ) : null}
      {onCheck ? (
        <button
          type="button"
          className="ml-auto rounded-2xl border border-[#FF9BB3]/40 bg-[#FF9BB3]/30 px-4 py-2 text-l3 font-semibold text-[#2D2D2D]/60 disabled:opacity-50"
          disabled={loading}
          onClick={onCheck}
        >
          {checkLabel}
        </button>
      ) : null}
    </div>
  )
}

export default function StepScaffold({
  question,
  condition,
  onSubmit,
  forcedFadingStage,
  fixedHints,
  v2SupportLevels,
  v2SessionId,
  onV2Event,
  v2InitialValues,
  v2InitialCheckCounts,
  v2EffectiveSupportLevels,
}: StepScaffoldProps) {
  const { language, isEnglish } = useLanguage()
  const localizedQuestion = questionText(question, language)
  const storeStage = useLearningStore((state) => state.fadingStage)
  const fadingStage = forcedFadingStage ?? storeStage
  const expectedParts = getExpectedPartCount(question)
  const isV2 = condition === 'adaptive_v2' || condition === 'fixed_fading'
  const englishFadingSelfEntry = isEnglish && condition === 'fading'

  const [step1Values, setStep1Values] = useState(() => v2InitialValues?.step1 ?? ['', '', ''])
  const [step2Values, setStep2Values] = useState(() =>
    v2InitialValues?.step2 ?? (condition === 'no_ai' || englishFadingSelfEntry || isV2 ? ['', '', ''] : ['1', String(question.factor), '']),
  )
  const [step3SubstitutionValues, setStep3SubstitutionValues] = useState(['', '', '', ''])
  const [answers, setAnswers] = useState(() => v2InitialValues?.answers ?? question.correctAnswers.map(() => ''))
  const [submitted, setSubmitted] = useState(false)

  const [step1Hint, setStep1Hint] = useState(fixedHints?.step1 ?? '')
  const [step2Hint, setStep2Hint] = useState(fixedHints?.step2 ?? '')
  const [step3Hint, setStep3Hint] = useState(fixedHints?.step3 ?? '')
  const [loadingStep, setLoadingStep] = useState<1 | 2 | 3 | null>(null)
  const [step1Checks, setStep1Checks] = useState(v2InitialCheckCounts?.[0] ?? 0)
  const [step2Checks, setStep2Checks] = useState(v2InitialCheckCounts?.[1] ?? 0)
  const [step3Checks, setStep3Checks] = useState(v2InitialCheckCounts?.[2] ?? 0)

  const [escalatedStages, setEscalatedStages] = useState<Array<FadingStage | null>>(() =>
    v2EffectiveSupportLevels && v2SupportLevels
      ? (['understand', 'structure', 'calculate'] as CognitiveStage[]).map((stage) =>
          v2EffectiveSupportLevels[stage] > v2SupportLevels[stage]
            ? SUPPORT_TO_STAGE[v2EffectiveSupportLevels[stage]]
            : null)
      : [null, null, null],
  )
  const [escalations, setEscalations] = useState([0, 0, 0])

  const problemStartedAtRef = useRef(0)
  const firstInteractionAtRef = useRef<number | null>(null)
  const firstHelpRequestAtRef = useRef<number | null>(null)
  const stepStartedAtRef = useRef<Array<number | null>>([null, null, null])
  const stepLastInteractionAtRef = useRef<Array<number | null>>([null, null, null])
  const escalationEventsRef = useRef<SupportEscalationRecord[][]>([[], [], []])
  const hintExposuresRef = useRef<HintExposureRecord[]>([])
  const v2EventCounterRef = useRef(0)
  const submitLockedRef = useRef(false)
  const actualEnteredRef = useRef<boolean[]>([false, false, false])
  const actualFirstInteractionRef = useRef<boolean[]>([false, false, false])
  const actualCompletedRef = useRef<boolean[]>([false, false, false])

  const canUseAi = condition !== 'no_ai'
  const canRecover = (condition === 'fading' || isV2) && !fixedHints
  const initialSupportLevel: FadingStage =
    condition === 'fixed' ? 'full_support' : condition === 'no_ai' ? 'none' : fadingStage
  const baselineStages = useMemo<FadingStage[]>(() => v2SupportLevels
    ? [
        SUPPORT_TO_STAGE[v2SupportLevels.understand],
        SUPPORT_TO_STAGE[v2SupportLevels.structure],
        SUPPORT_TO_STAGE[v2SupportLevels.calculate],
      ]
    : [initialSupportLevel, initialSupportLevel, initialSupportLevel], [
    initialSupportLevel,
    v2SupportLevels,
  ])
  const effectiveStages = escalatedStages.map((stage, index) => stage ?? baselineStages[index]!)

  const emitV2 = useCallback((event: V2EventInput) => {
    if (!isV2 || !onV2Event) return
    v2EventCounterRef.current += 1
    onV2Event({
      ...event,
      eventId: `${v2SessionId ?? 0}:${question.id}:${event.stage}:${event.type}:${Date.now()}:${v2EventCounterRef.current}`,
      problemId: question.id,
      timestamp: Date.now(),
    } as StageInteractionEvent)
  }, [isV2, onV2Event, question.id, v2SessionId])

  const displayedHintText = useCallback(
    (text: string, stage: FadingStage) => {
      if ((condition === 'fading' || isV2) && stage === 'none') return isEnglish ? 'No hint is available at this level. Read the problem carefully and keep thinking on your own.' : NO_SUPPORT_MESSAGE
      if ((condition === 'fading' || isV2) && stage === 'minimal') {
        const feedbackPrefix = `${INCORRECT_CHECK_PREFIX}\n`
        if (text.startsWith(feedbackPrefix)) {
          return `${INCORRECT_CHECK_PREFIX}\n${firstSentenceZh(text.slice(feedbackPrefix.length))}`
        }
        return firstSentenceZh(text)
      }
      return text
    },
    [condition, isEnglish, isV2],
  )

  const completeActualStage = useCallback((step: 1 | 2 | 3, completionReason: 'confirmed_correct' | 'advanced_to_next_stage' | 'problem_submitted') => {
    const index = step - 1
    if (actualCompletedRef.current[index]) return
    actualCompletedRef.current[index] = true
    emitV2({
      type: 'stage_completed_actual',
      stage: STEP_TO_COGNITIVE_STAGE[step],
      completionReason,
    })
  }, [emitV2])

  const recordInteraction = useCallback((
    step: 1 | 2 | 3,
    interactionType: 'field_focus' | 'field_change' | 'hint_view' | 'check' | 'help_request' = 'field_change',
  ) => {
    const now = Date.now()
    if (!problemStartedAtRef.current) problemStartedAtRef.current = now
    if (firstInteractionAtRef.current == null) firstInteractionAtRef.current = now
    const index = step - 1
    if (step > 1 && actualEnteredRef.current[step - 2]) {
      completeActualStage((step - 1) as 1 | 2, 'advanced_to_next_stage')
    }
    if (!actualEnteredRef.current[index]) {
      actualEnteredRef.current[index] = true
      emitV2({
        type: 'stage_entered',
        stage: STEP_TO_COGNITIVE_STAGE[step],
        baselineSupportLevel: STAGE_TO_SUPPORT[baselineStages[index]!],
      })
    }
    if (!actualFirstInteractionRef.current[index]) {
      actualFirstInteractionRef.current[index] = true
      emitV2({
        type: 'stage_first_interaction',
        stage: STEP_TO_COGNITIVE_STAGE[step],
        interactionType,
      })
    }
    if (stepStartedAtRef.current[index] == null) stepStartedAtRef.current[index] = now
    stepLastInteractionAtRef.current[index] = now
  }, [baselineStages, completeActualStage, emitV2])

  const emitV2FieldChange = useCallback((
    step: 1 | 2 | 3,
    fieldId: string,
    previousValue: string,
    value: string,
  ) => {
    emitV2({
      type: 'field_changed',
      stage: STEP_TO_COGNITIVE_STAGE[step],
      fieldId,
      previousValue,
      value,
      source: 'child_entered',
      critical: true,
    })
  }, [emitV2])

  const v2FieldsForStep = useCallback((step: 1 | 2 | 3): {
    fields: StageFieldSnapshot[]
    correctness: boolean[]
  } => {
    if (step === 1) {
      return {
        fields: [
          { fieldId: 'larger_quantity', value: step1Values[0]!, source: 'child_entered', critical: true },
          { fieldId: 'multiplier', value: step1Values[1]!, source: 'child_entered', critical: true },
          { fieldId: 'known_amount', value: step1Values[2]!, source: 'child_entered', critical: true },
        ],
        correctness: checkHintInputs(step1Values, [
          question.largerLabel,
          String(question.factor),
          String(question.knownAmount),
        ]),
      }
    }
    if (step === 2) {
      return {
        fields: [
          { fieldId: 'reference_parts', value: step2Values[0]!, source: 'child_entered', critical: true },
          { fieldId: 'larger_parts', value: step2Values[1]!, source: 'child_entered', critical: true },
          { fieldId: 'combined_parts', value: step2Values[2]!, source: 'child_entered', critical: true },
        ],
        correctness: checkHintInputs(step2Values, ['1', String(question.factor), String(expectedParts)]),
      }
    }
    const answerValues = answers.map((value) => value.trim())
    return {
      fields: [
        { fieldId: 'smaller_answer', value: answerValues[0] ?? '', source: 'child_entered', critical: true },
        { fieldId: 'larger_answer', value: answerValues[1] ?? '', source: 'child_entered', critical: true },
        { fieldId: 'known_amount_operand', value: String(question.knownAmount), source: 'system_prefilled', critical: false },
        { fieldId: 'parts_operand', value: step2Values[2] ?? '', source: 'system_computed', critical: false },
        { fieldId: 'one_part_operand', value: answerValues[0] ?? '', source: 'system_computed', critical: false },
        { fieldId: 'factor_operand', value: String(question.factor), source: 'system_prefilled', critical: false },
      ],
      correctness: [
        ...checkHintInputs(answerValues, question.correctAnswers.map(String)),
        true,
        step2Values[2] === String(expectedParts),
        answerValues[0] === String(question.correctAnswers[0]),
        true,
      ],
    }
  }, [answers, expectedParts, question, step1Values, step2Values])

  const emitV2Check = useCallback((step: 1 | 2 | 3, checkIndex: number) => {
    if (!isV2) return
    const snapshot = v2FieldsForStep(step)
    emitV2({
      type: 'check_submitted',
      stage: STEP_TO_COGNITIVE_STAGE[step],
      checkIndex,
      fields: snapshot.fields,
      fieldCorrectness: snapshot.correctness,
    })
  }, [emitV2, isV2, v2FieldsForStep])

  const recordHintExposure = useCallback(
    (
      step: 1 | 2 | 3,
      stage: FadingStage,
      text: string,
      source: HintExposureRecord['source'],
      generatedAt = Date.now(),
    ) => {
      if (stage === 'none' || !text.trim()) return
      const visibleText = displayedHintText(text, stage).trim()
      hintExposuresRef.current.push({
        step,
        supportLevel: stage,
        hintText: visibleText,
        source,
        generatedAt,
        shownAt: Date.now(),
      })
      emitV2({
        type: 'hint_shown',
        stage: STEP_TO_COGNITIVE_STAGE[step],
        supportLevel: STAGE_TO_SUPPORT[stage],
        source,
        hintText: visibleText,
        revealedFieldIds: revealedFieldIds(step, stage),
      })
    },
    [displayedHintText, emitV2],
  )

  const displayedHints = useMemo(
    () =>
      [step1Hint, step2Hint, step3Hint].map((hint, index) =>
        displayedHintText(hint, effectiveStages[index]!),
      ),
    [displayedHintText, effectiveStages, step1Hint, step2Hint, step3Hint],
  )

  useEffect(() => {
    const now = Date.now()
    problemStartedAtRef.current = now
    stepStartedAtRef.current[0] = now
  }, [question.id])

  useEffect(() => {
    if (fixedHints || !canUseAi) return
    let cancelled = false
    const [stage1, stage2, stage3] = baselineStages as [FadingStage, FadingStage, FadingStage]
    const hintPromise = isEnglish ? Promise.resolve([
      englishHint(question, stage1, 1),
      englishHint(question, stage2, 2),
      englishHint(question, stage3, 3),
    ] as const) : Promise.all([
      stage1 === 'full_support'
        ? generateStep1InitialFullSupport(question)
        : generateStep1Hint(question, stage1, ['', '', ''], [false, false, false], condition),
      generateStep2InitialHint(question, stage2, condition),
      generateStep3Hint(question, stage3, condition),
    ])
    void hintPromise.then(([hint1, hint2, hint3]) => {
      if (cancelled) return
      const generatedAt = Date.now()
      setStep1Hint(hint1)
      setStep2Hint(hint2)
      setStep3Hint(hint3)
      recordHintExposure(1, stage1, hint1, 'initial', generatedAt)
      recordHintExposure(2, stage2, hint2, 'initial', generatedAt)
      recordHintExposure(3, stage3, hint3, 'initial', generatedAt)
      setLoadingStep(null)
    })
    return () => {
      cancelled = true
    }
  }, [baselineStages, canUseAi, condition, fixedHints, isEnglish, question, recordHintExposure])

  const regenerateHint = useCallback(
    async (step: 1 | 2 | 3, stage: FadingStage, checking = false) => {
      setLoadingStep(step)
      try {
        if (fixedHints) {
          const hint = [fixedHints.step1, fixedHints.step2, fixedHints.step3 ?? ''][step - 1]!
          if (step === 1) setStep1Hint(hint)
          if (step === 2) setStep2Hint(hint)
          if (step === 3) setStep3Hint(hint)
          return
        }
        let hint = ''
        if (isEnglish) {
          const values = step === 1
            ? step1Values
            : step === 2
              ? step2Values
              : englishFadingSelfEntry
                ? [...step3SubstitutionValues, ...answers]
                : answers
          const expected = step === 1
            ? [question.largerLabel, String(question.factor), String(question.knownAmount)]
            : step === 2
              ? ['1', String(question.factor), String(expectedParts)]
              : englishFadingSelfEntry
                ? [
                    String(question.knownAmount),
                    String(expectedParts),
                    String(question.correctAnswers[0]),
                    String(question.factor),
                    ...question.correctAnswers.map(String),
                  ]
                : question.correctAnswers.map(String)
          if (checking && values.every((value) => !value.trim())) {
            hint = 'Try answering this step before checking.'
          } else if (checking && checkHintInputs(values, expected).every(Boolean)) {
            hint = 'This step is correct. Well done!'
          } else {
            hint = englishHint(question, stage, step)
            if (checking && stage !== 'none') hint = `Some answers in this step are not correct yet. Use the hint below and check again.\n${hint}`
          }
          if (step === 1) setStep1Hint(hint)
          if (step === 2) setStep2Hint(hint)
          if (step === 3) setStep3Hint(hint)
          recordHintExposure(step, stage, hint, checking ? 'check_feedback' : 'help_request')
          return
        }
        if (step === 1) {
          const expected = [question.largerLabel, String(question.factor), String(question.knownAmount)]
          if (!checking) {
            hint = stage === 'full_support'
              ? await generateStep1InitialFullSupport(question)
              : await generateStep1Hint(
                  question,
                  stage,
                  ['', '', ''],
                  [false, false, false],
                  condition,
                )
          } else {
            const correctness = checkHintInputs(step1Values, expected)
            if (step1Values.every((value) => !value.trim())) {
              hint = EMPTY_CHECK_HINT
            } else {
              hint = await generateStep1Hint(
                question, stage, step1Values, correctness, condition,
              )
              if (stage !== 'none' && !correctness.every(Boolean)) {
                hint = `${INCORRECT_CHECK_PREFIX}\n${hint}`
              }
            }
          }
        } else if (step === 2) {
          if (!checking) {
            hint = await generateStep2InitialHint(question, stage, condition)
          } else {
            const expected = ['1', String(question.factor), String(expectedParts)]
            const correctness = checkHintInputs(step2Values, expected)
            if (step2Values.every((value) => !value.trim())) {
              hint = EMPTY_CHECK_HINT
            } else {
              hint = await generateStep2Hint(
                question, stage, step2Values, correctness, condition,
              )
              if (stage !== 'none' && !correctness.every(Boolean)) {
                hint = `${INCORRECT_CHECK_PREFIX}\n${hint}`
              }
            }
          }
        } else {
          if (checking) {
            const correctness = checkHintInputs(answers, question.correctAnswers.map(String))
            if (answers.every((value) => !value.trim())) {
              hint = '请先填写这一部分，再点击检查。'
            } else if (correctness.every(Boolean)) {
              hint = '这一步已经算对了，做得很好！'
            } else {
              hint = await generateStep3Hint(question, stage, condition)
              if (stage !== 'none') hint = `${INCORRECT_CHECK_PREFIX}\n${hint}`
            }
          } else {
            hint = await generateStep3Hint(question, stage, condition)
          }
        }
        if (step === 1) setStep1Hint(hint)
        if (step === 2) setStep2Hint(hint)
        if (step === 3) setStep3Hint(hint)
        recordHintExposure(step, stage, hint, checking ? 'check_feedback' : 'help_request')
      } finally {
        setLoadingStep(null)
      }
    },
    [answers, condition, englishFadingSelfEntry, expectedParts, fixedHints, isEnglish, question, recordHintExposure, step1Values, step2Values, step3SubstitutionValues],
  )

  const escalate = (step: 1 | 2 | 3) => {
    const index = step - 1
    const next = escalateStage(effectiveStages[index]!)
    if (!next) return
    const now = Date.now()
    recordInteraction(step, 'help_request')
    emitV2({
      type: 'help_requested',
      stage: STEP_TO_COGNITIVE_STAGE[step],
      fromSupportLevel: STAGE_TO_SUPPORT[effectiveStages[index]!],
      toSupportLevel: STAGE_TO_SUPPORT[next],
    })
    if (firstHelpRequestAtRef.current == null) firstHelpRequestAtRef.current = now
    escalationEventsRef.current[index]!.push({
      fromLevel: effectiveStages[index]!,
      toLevel: next,
      timestamp: now,
    })
    setEscalatedStages((stages) => stages.map((stage, i) => (i === index ? next : stage)))
    setEscalations((counts) => counts.map((count, i) => (i === index ? count + 1 : count)))
    void regenerateHint(step, next)
  }

  const checkStep1 = () => {
    recordInteraction(1, 'check')
    emitV2Check(1, step1Checks + 1)
    if (v2FieldsForStep(1).correctness.every(Boolean)) completeActualStage(1, 'confirmed_correct')
    setStep1Checks((count) => count + 1)
    void regenerateHint(1, effectiveStages[0]!, true)
  }
  const checkStep2 = () => {
    recordInteraction(2, 'check')
    emitV2Check(2, step2Checks + 1)
    if (v2FieldsForStep(2).correctness.every(Boolean)) completeActualStage(2, 'confirmed_correct')
    setStep2Checks((count) => count + 1)
    void regenerateHint(2, effectiveStages[1]!, true)
  }
  const checkStep3 = () => {
    recordInteraction(3, 'check')
    emitV2Check(3, step3Checks + 1)
    if (v2FieldsForStep(3).correctness.filter((_, index) => v2FieldsForStep(3).fields[index]?.critical !== false).every(Boolean)) completeActualStage(3, 'confirmed_correct')
    setStep3Checks((count) => count + 1)
    void regenerateHint(3, effectiveStages[2]!, true)
  }

  const submit = () => {
    const numericAnswers = answers.map((value) => Number.parseFloat(value.trim()))
    if (submitted || submitLockedRef.current || numericAnswers.some((value) => !Number.isFinite(value))) return
    submitLockedRef.current = true
    recordInteraction(3)
    const completedAt = Date.now()
    const problemStartedAt = problemStartedAtRef.current || completedAt
    const step1Correctness = checkHintInputs(step1Values, [
      question.largerLabel,
      String(question.factor),
      String(question.knownAmount),
    ])
    const step2Correctness = checkHintInputs(step2Values, [
      '1',
      String(question.factor),
      String(expectedParts),
    ])
    const step3Values = englishFadingSelfEntry
      ? [...step3SubstitutionValues, ...answers].map((value) => value.trim())
      : answers.map((value) => value.trim())
    const step3Correctness = checkHintInputs(
      step3Values,
      englishFadingSelfEntry
        ? [
            String(question.knownAmount),
            String(expectedParts),
            String(question.correctAnswers[0]),
            String(question.factor),
            ...question.correctAnswers.map(String),
          ]
        : question.correctAnswers.map(String),
    )
    const enteredByStep = [step1Values, step2Values, step3Values]
    const correctnessByStep = [step1Correctness, step2Correctness, step3Correctness]
    const checkCounts = [step1Checks, step2Checks, step3Checks]

    if (isV2) {
      ;([1, 2, 3] as const).forEach((step) => {
        recordInteraction(step, 'field_change')
        completeActualStage(step, 'problem_submitted')
        const snapshot = v2FieldsForStep(step)
        emitV2({
          type: 'stage_completed',
          stage: STEP_TO_COGNITIVE_STAGE[step],
          fields: snapshot.fields,
          fieldCorrectness: snapshot.correctness,
        })
      })
    }

    const makeStepRecord = (step: 1 | 2 | 3): StepProcessRecord => {
      const index = step - 1
      const startedAt = stepStartedAtRef.current[index] ?? problemStartedAt
      const endedAt = stepLastInteractionAtRef.current[index] ?? completedAt
      const displayedHintsForStep = hintExposuresRef.current.filter((hint) => hint.step === step)
      return {
        enteredValues: [...enteredByStep[index]!],
        fieldCorrectness: [...correctnessByStep[index]!],
        isCorrect: correctnessByStep[index]!.every(Boolean),
        checkCount: checkCounts[index]!,
        stepStartedAt: startedAt,
        stepCompletedAt: endedAt,
        stepTime: elapsedSeconds(startedAt, endedAt),
        initialSupportLevel: baselineStages[index]!,
        actualSupportLevelShown: effectiveStages[index]!,
        aiSupportShown: displayedHintsForStep.length > 0,
        helpRequestCount: escalations[index]!,
        supportEscalations: [...escalationEventsRef.current[index]!],
        displayedHints: displayedHintsForStep,
      }
    }

    setSubmitted(true)
    onSubmit(numericAnswers, {
      step1Escalations: escalations[0]!,
      step2Escalations: escalations[1]!,
      step3Escalations: escalations[2]!,
      steps: {
        step1: makeStepRecord(1),
        step2: makeStepRecord(2),
        step3: makeStepRecord(3),
      },
      timing: {
        problemStartedAt,
        problemCompletedAt: completedAt,
        totalProblemTime: elapsedSeconds(problemStartedAt, completedAt),
        timeToFirstInteraction:
          firstInteractionAtRef.current == null
            ? null
            : elapsedSeconds(problemStartedAt, firstInteractionAtRef.current),
        timeBeforeFirstHelpRequest:
          firstHelpRequestAtRef.current == null
            ? null
            : elapsedSeconds(problemStartedAt, firstHelpRequestAtRef.current),
      },
    })
  }

  const unit = localizedQuestion.unit
  const isRibbonLengthQuestion = question.id === 'm004'
  const relationshipLabel = isEnglish
    ? question.subtype === 'sum'
      ? `${localizedQuestion.baseLabel} and ${localizedQuestion.largerLabel} altogether`
      : `${localizedQuestion.largerLabel} has more than ${localizedQuestion.baseLabel}`
    : getPartRelationshipLabel(question)
  const showRecovery = (index: number) =>
    canRecover && escalateStage(effectiveStages[index]!) !== null

  return (
    <div className="app-card p-5">
      <div className="inline-flex rounded-full border border-[#FF9BB3]/40 bg-[#FF9BB3]/30 px-3 py-1 text-l3 font-medium text-[#2D2D2D]">
        {localizedQuestion.subject}
      </div>
      <div className="text-question mt-3 text-[#2D2D2D]">{localizedQuestion.content}</div>

      <section className="mt-4 rounded-2xl border border-[#C8C9E8] bg-white p-4" onFocusCapture={() => recordInteraction(1, 'field_focus')}>
        <div className="text-l2 text-[#2D2D2D]">{isEnglish ? 'Step 1 — Understand' : 'Step 1 — 读题理解'}</div>
        <div className="mt-3 space-y-3 text-l3 text-[#2D2D2D]">
          <label className="flex flex-wrap items-center gap-2">
            <select
              className={inputClass}
              value={step1Values[0]}
              onChange={(event) => {
                recordInteraction(1)
                emitV2FieldChange(1, 'larger_quantity', step1Values[0]!, event.target.value)
                setStep1Values((values) => [event.target.value, values[1]!, values[2]!])
              }}
            >
              <option value="">{isEnglish ? 'Select' : '请选择'}</option>
              <option value={question.baseLabel}>{localizedQuestion.baseLabel}</option>
              <option value={question.largerLabel}>{localizedQuestion.largerLabel}</option>
            </select>
            <span>{isEnglish ? (isRibbonLengthQuestion ? 'is longer' : 'has the larger quantity') : (isRibbonLengthQuestion ? '的长度更长' : '的数量更多')}</span>
          </label>
          <label className="flex flex-wrap items-center gap-2">
            <span>
              {isEnglish ? `${localizedQuestion.largerLabel} is` : `${question.largerLabel}${isRibbonLengthQuestion ? '的长度是' : '的数量是'}${question.baseLabel}的`}
            </span>
            <input
              className={inputClass}
              type="number"
              inputMode="decimal"
              aria-label={isEnglish ? 'Multiplier' : '倍数'}
              value={step1Values[1]}
              onChange={(event) => {
                recordInteraction(1)
                emitV2FieldChange(1, 'multiplier', step1Values[1]!, event.target.value)
                setStep1Values((values) => [values[0]!, event.target.value, values[2]!])
              }}
            />
            <span>{isEnglish ? `times as ${isRibbonLengthQuestion ? 'long' : 'many'} as ${localizedQuestion.baseLabel}` : '倍'}</span>
          </label>
          <label className="flex flex-wrap items-center gap-2">
            <span>{isEnglish ? `The ${question.subtype === 'sum' ? 'total' : 'difference'} is` : (question.subtype === 'sum' ? '总数是' : '数量差是')}</span>
            <input
              className={inputClass}
              type="number"
              inputMode="decimal"
              aria-label={isEnglish ? (question.subtype === 'sum' ? 'Total' : 'Difference') : (question.subtype === 'sum' ? '总数' : '差')}
              value={step1Values[2]}
              onChange={(event) => {
                recordInteraction(1)
                emitV2FieldChange(1, 'known_amount', step1Values[2]!, event.target.value)
                setStep1Values((values) => [values[0]!, values[1]!, event.target.value])
              }}
            />
            <span>{unit}</span>
          </label>
        </div>
        {canUseAi ? (
          <>
            <HintPanel loading={loadingStep === 1} text={displayedHints[0] ?? ''} />
            <HintActions
              canEscalate={showRecovery(0)} loading={loadingStep === 1}
              onEscalate={() => escalate(1)} onCheck={checkStep1}
              checkLabel={isEnglish ? (step1Checks ? 'Check again' : 'Check') : (step1Checks ? '重新检查' : '检查一下')}
            />
          </>
        ) : null}
      </section>

      <section className="mt-4 rounded-2xl border border-[#C8C9E8] bg-white p-4" onFocusCapture={() => recordInteraction(2, 'field_focus')}>
        <div className="text-l2 text-[#2D2D2D]">{isEnglish ? 'Step 2 — Structure' : 'Step 2 — 列份数关系'}</div>
        <div className="mt-3 space-y-2 text-l3 text-[#2D2D2D]">
          <div className="mb-3">{isEnglish ? 'Use “parts” to represent the relationship between the two quantities.' : '请用“份”表示两个数量之间的关系：'}</div>
          {condition === 'no_ai' || englishFadingSelfEntry || isV2 ? (
            <>
              <label className="flex flex-wrap items-center gap-2">
                <span>{localizedQuestion.baseLabel}:</span>
                <input
                  className={inputClass}
                  type="number"
                  inputMode="decimal"
                  aria-label={isEnglish ? `${localizedQuestion.baseLabel} parts` : `${question.baseLabel}的份数`}
                  value={step2Values[0]}
                  onChange={(event) => {
                    recordInteraction(2)
                    emitV2FieldChange(2, 'reference_parts', step2Values[0]!, event.target.value)
                    setStep2Values((values) => [event.target.value, values[1]!, values[2]!])
                  }}
                />
                <span>{isEnglish ? 'part(s)' : '份'}</span>
              </label>
              <label className="flex flex-wrap items-center gap-2">
                <span>{localizedQuestion.largerLabel}:</span>
                <input
                  className={inputClass}
                  type="number"
                  inputMode="decimal"
                  aria-label={isEnglish ? `${localizedQuestion.largerLabel} parts` : `${question.largerLabel}的份数`}
                  value={step2Values[1]}
                  onChange={(event) => {
                    recordInteraction(2)
                    emitV2FieldChange(2, 'larger_parts', step2Values[1]!, event.target.value)
                    setStep2Values((values) => [values[0]!, event.target.value, values[2]!])
                  }}
                />
                <span>{isEnglish ? 'part(s)' : '份'}</span>
              </label>
            </>
          ) : (
            <>
              <div>{localizedQuestion.baseLabel}: 1 {isEnglish ? 'part' : '份'}</div>
              <div>{localizedQuestion.largerLabel}: {question.factor} {isEnglish ? 'parts' : '份'}</div>
            </>
          )}
          <label className="flex flex-wrap items-center gap-2 font-semibold">
            <span>{relationshipLabel}{isEnglish ? ':' : '：'}</span>
            <input
              className={inputClass}
              type="number"
              inputMode="decimal"
              aria-label={isEnglish ? (question.subtype === 'sum' ? 'Total parts' : 'Difference in parts') : (question.subtype === 'sum' ? '总份数' : '相差份数')}
              value={step2Values[2]}
              onChange={(event) => {
                recordInteraction(2)
                emitV2FieldChange(2, 'combined_parts', step2Values[2]!, event.target.value)
                setStep2Values((values) => [values[0]!, values[1]!, event.target.value])
              }}
            />
            <span>{isEnglish ? 'part(s)' : '份'}</span>
          </label>
        </div>
        {canUseAi ? (
          <>
            <HintPanel loading={loadingStep === 2} text={displayedHints[1] ?? ''} />
            <HintActions
              canEscalate={showRecovery(1)} loading={loadingStep === 2}
              onEscalate={() => escalate(2)} onCheck={checkStep2}
              checkLabel={isEnglish ? (step2Checks ? 'Check again' : 'Check') : (step2Checks ? '重新检查' : '检查一下')}
            />
          </>
        ) : null}
      </section>

      <section className="mt-4 rounded-2xl border border-[#C8C9E8] bg-white p-4" onFocusCapture={() => recordInteraction(3, 'field_focus')}>
        <div className="text-l2 text-[#2D2D2D]">{isEnglish ? 'Step 3 — Calculate' : 'Step 3 — 计算并作答'}</div>
        <div className="mt-3 space-y-4 text-l3 text-[#2D2D2D]">
          <label className="block">
            <span className="block font-semibold">
              {condition === 'no_ai' ? `${localizedQuestion.baseLabel}:` : `${localizedQuestion.baseLabel} (${isEnglish ? '1 part' : '1份'}):`}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-2">
              <span>
                {isEnglish ? (question.subtype === 'sum' ? 'Total ÷ total number of parts' : 'Difference in quantity ÷ difference in parts') : (question.subtype === 'sum' ? '总数 ÷ 总份数' : '数量差 ÷ 相差份数')} ={' '}
                {englishFadingSelfEntry ? (
                  <>
                    <input
                      className={inputClass}
                      type="number"
                      inputMode="decimal"
                      aria-label={question.subtype === 'sum' ? 'Substituted total' : 'Substituted difference'}
                      value={step3SubstitutionValues[0]}
                      onChange={(event) => {
                        recordInteraction(3)
                        setStep3SubstitutionValues((values) => [event.target.value, values[1]!, values[2]!, values[3]!])
                      }}
                      disabled={submitted}
                    />
                    {' ÷ '}
                    <input
                      className={inputClass}
                      type="number"
                      inputMode="decimal"
                      aria-label="Substituted number of parts"
                      value={step3SubstitutionValues[1]}
                      onChange={(event) => {
                        recordInteraction(3)
                        setStep3SubstitutionValues((values) => [values[0]!, event.target.value, values[2]!, values[3]!])
                      }}
                      disabled={submitted}
                    />
                    {' = '}
                  </>
                ) : condition === 'no_ai' ? null : `${question.knownAmount} ÷ ${step2Values[2] || '？'} =`}
              </span>
              <input
                className={inputClass}
                type="number"
                inputMode="decimal"
                aria-label={isEnglish ? `${localizedQuestion.baseLabel} answer` : `${question.baseLabel}的答案`}
                value={answers[0] ?? ''}
                onChange={(event) => {
                  recordInteraction(3)
                  emitV2FieldChange(3, 'smaller_answer', answers[0] ?? '', event.target.value)
                  setAnswers((values) => [event.target.value, values[1] ?? ''])
                }}
                disabled={submitted}
              />
              <span>{unit}</span>
            </span>
          </label>
          <label className="block">
            <span className="block font-semibold">
              {condition === 'no_ai'
                ? `${localizedQuestion.largerLabel}:`
                : `${localizedQuestion.largerLabel} (${question.factor} ${isEnglish ? 'parts' : '份'}):`}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-2">
              <span>
                {isEnglish ? 'Value of 1 part × number of parts' : '1份的数量 × 倍数'} ={' '}
                {englishFadingSelfEntry ? (
                  <>
                    <input
                      className={inputClass}
                      type="number"
                      inputMode="decimal"
                      aria-label="Substituted value of 1 part"
                      value={step3SubstitutionValues[2]}
                      onChange={(event) => {
                        recordInteraction(3)
                        setStep3SubstitutionValues((values) => [values[0]!, values[1]!, event.target.value, values[3]!])
                      }}
                      disabled={submitted}
                    />
                    {' × '}
                    <input
                      className={inputClass}
                      type="number"
                      inputMode="decimal"
                      aria-label="Substituted number of parts for the larger quantity"
                      value={step3SubstitutionValues[3]}
                      onChange={(event) => {
                        recordInteraction(3)
                        setStep3SubstitutionValues((values) => [values[0]!, values[1]!, values[2]!, event.target.value])
                      }}
                      disabled={submitted}
                    />
                    {' = '}
                  </>
                ) : condition === 'no_ai' ? null : `${answers[0] || '？'} × ${question.factor} =`}
              </span>
              <input
                className={inputClass}
                type="number"
                inputMode="decimal"
                aria-label={isEnglish ? `${localizedQuestion.largerLabel} answer` : `${question.largerLabel}的答案`}
                value={answers[1] ?? ''}
                onChange={(event) => {
                  recordInteraction(3)
                  emitV2FieldChange(3, 'larger_answer', answers[1] ?? '', event.target.value)
                  setAnswers((values) => [values[0] ?? '', event.target.value])
                }}
                disabled={submitted}
              />
              <span>{unit}</span>
            </span>
          </label>
        </div>
        {canUseAi ? (
          <>
            <HintPanel loading={loadingStep === 3} text={displayedHints[2] ?? ''} />
            <HintActions
              canEscalate={showRecovery(2)} loading={loadingStep === 3}
              onEscalate={() => escalate(3)}
              onCheck={checkStep3}
              checkLabel={isEnglish ? (step3Checks ? 'Check again' : 'Check') : (step3Checks ? '重新检查' : '检查一下')}
            />
          </>
        ) : null}
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            className="app-btn-primary rounded-2xl px-5 py-2.5 disabled:opacity-50"
            disabled={submitted || answers.some((value) => !value.trim()) || (englishFadingSelfEntry && step3SubstitutionValues.some((value) => !value.trim()))}
            onClick={submit}
          >
            {isEnglish ? 'Submit answers' : '提交答案'}
          </button>
        </div>
      </section>
    </div>
  )
}
