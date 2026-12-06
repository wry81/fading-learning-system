import type { QuestionData } from '../data/questions'
import type { FadingStage, StudyCondition } from '../types'

export const EMPTY_CHECK_HINT = '先试着从题目里找找两个数量、倍数和已知的总数或差吧～'

function effectiveStage(stage: FadingStage, condition: StudyCondition): FadingStage {
  if (condition !== 'fixed') return stage
  return 'full_support'
}


export function deterministicStep3Hint(question: QuestionData, stage: FadingStage): string {
  if (stage === 'none') return ''
  if (stage === 'minimal') return '先求出1份的数量，再求另一个数量；如果心算有困难，可以在草稿纸上列竖式。'
  if (stage === 'partial') {
    return `先用题目给出的${question.subtype === 'sum' ? '总数除以总份数' : '差除以相差份数'}求出1份，再用1份乘倍数求出另一个数量。列除法竖式时，把已知数量写在除号里面、份数写在除号外面，从最高位开始依次试商、相乘、相减并落下下一位；得到1份后，再列乘法竖式计算另一个数量。`
  }
  const parts = question.subtype === 'sum' ? 1 + question.factor : question.factor - 1
  return `先计算 ${question.knownAmount} ÷ ${parts}，求出${question.baseLabel}这1份的数量。列除法竖式时，把 ${question.knownAmount} 写在除号里面，把 ${parts} 写在除号外面；从最高位开始，依次试商、相乘、相减，再落下下一位，直到算完。然后把刚求出的1份数量与 ${question.factor} 列乘法竖式：数位对齐，从个位开始逐位相乘，记得处理进位，就能求出${question.largerLabel}的数量。`
}

export function generateStep1InitialFullSupport(question: QuestionData): Promise<string> {
  return Promise.resolve(
    `题目告诉我们${question.largerLabel}的数量是${question.baseLabel}的${question.factor}倍，所以${question.largerLabel}的数量更多。题目给出的${question.subtype === 'sum' ? '总数' : '差'}是${question.knownAmount}${question.answerUnits[0] ?? ''}。`,
  )
}

export function generateStep2InitialHint(question: QuestionData, stage: FadingStage, condition: StudyCondition): Promise<string> {
  if (condition === 'no_ai' || (condition === 'fading' && stage === 'none')) return Promise.resolve('')
  const resolved = effectiveStage(stage, condition)
  if (resolved === 'minimal') return Promise.resolve('试着用“份”表示两个数量之间的关系。')
  if (resolved === 'partial') return Promise.resolve('把较小的数量看作1份，再根据倍数关系表示另一个数量。')
  const partCalculation = question.subtype === 'sum'
    ? `1 + ${question.factor} = ${question.factor + 1}`
    : `${question.factor} - 1 = ${question.factor - 1}`
  return Promise.resolve(
    `${question.baseLabel}可以看作1份，${question.largerLabel}是${question.factor}份。${question.subtype === 'sum' ? '两个数量合起来' : `${question.largerLabel}比${question.baseLabel}多出的部分`}对应 ${partCalculation} 份，也就是${question.subtype === 'sum' ? question.factor + 1 : question.factor - 1}份。`,
  )
}

export function generateStep2InitialFullSupport(question: QuestionData): Promise<string> {
  return generateStep2InitialHint(question, 'full_support', 'fading')
}

export function generateStep3InitialFullSupport(question: QuestionData): Promise<string> {
  return Promise.resolve(deterministicStep3Hint(question, 'full_support'))
}

export function generateStep3Hint(question: QuestionData, stage: FadingStage, condition: StudyCondition): Promise<string> {
  if (condition === 'no_ai') return Promise.resolve('')
  return Promise.resolve(deterministicStep3Hint(question, effectiveStage(stage, condition)))
}

export function generateStep1Hint(
  question: QuestionData, stage: FadingStage, studentInputs: string[], inputsCorrect: boolean[], condition: StudyCondition,
): Promise<string> {
  if (condition === 'no_ai' || (condition === 'fading' && stage === 'none')) return Promise.resolve('')
  const resolved = effectiveStage(stage, condition)
  const checked = studentInputs.some((value) => value.trim())
  const allCorrect = checked && inputsCorrect.every(Boolean)
  if (allCorrect) return Promise.resolve('你已经找对了数量更多的一方、倍数和题目给出的已知数量！')
  if (resolved === 'minimal') return Promise.resolve('先找出题目中的倍数关系和已知数量。')
  if (resolved === 'partial') return Promise.resolve('先找一找谁的数量更多、是多少倍，以及题目给出的总数或差。')
  return generateStep1InitialFullSupport(question)
}

export function generateStep2Hint(
  question: QuestionData, stage: FadingStage, studentInputs: string[], inputsCorrect: boolean[], condition: StudyCondition,
): Promise<string> {
  const checked = studentInputs.some((value) => value.trim())
  if (checked && inputsCorrect.every(Boolean)) {
    return Promise.resolve('你已经正确建立了两个数量的份数关系！')
  }
  return generateStep2InitialHint(question, stage, condition)
}

export async function generateTutorialStep1Hint(): Promise<string> {
  return '找找题目里有几个数字？哪个是铅笔的数量，哪个是总价格？'
}
export async function generateTutorialStep2Hint(): Promise<string> {
  return '先用总价格 ÷ 铅笔数量，再用每支价格 × 要买的数量。'
}
export async function generateTutorialStep3Hint(): Promise<string> {
  return '用每支铅笔的价格乘16，在草稿纸上算出总价。'
}
