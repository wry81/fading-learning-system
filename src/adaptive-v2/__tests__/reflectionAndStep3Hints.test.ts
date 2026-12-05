import { describe, expect, it } from 'vitest'

import { experimentQuestions } from '../../data/questions'
import { deterministicStep3Hint, generateStep3Hint } from '../../utils/aiHints'
import { V2_DIFFICULTY_OPTIONS, V2_OWNERSHIP_OPTIONS } from '../../utils/reflectionOptions'

describe('V2 reflection labels and Step 3 fallback hints', () => {
  it('gives every ownership and difficulty rating an exact description', () => {
    expect(V2_OWNERSHIP_OPTIONS).toHaveLength(5)
    expect(V2_DIFFICULTY_OPTIONS).toHaveLength(5)
    expect(V2_OWNERSHIP_OPTIONS.every((label) => label.trim().length > 0)).toBe(true)
    expect(V2_DIFFICULTY_OPTIONS.every((label) => label.trim().length > 0)).toBe(true)
  })

  it('provides level-appropriate deterministic Step 3 fallbacks', () => {
    const question = experimentQuestions('倍数份数关系')[0]!
    const full = deterministicStep3Hint(question, 'full_support')
    const partial = deterministicStep3Hint(question, 'partial')
    const minimal = deterministicStep3Hint(question, 'minimal')

    expect(full).toContain(String(question.knownAmount))
    expect(full).toContain(String(question.factor))
    expect(partial).not.toContain(String(question.knownAmount))
    expect(minimal).not.toContain(String(question.knownAmount))
    expect(deterministicStep3Hint(question, 'none')).toBe('')
    expect([full, partial, minimal]).not.toContain('暂时无法获取提示，请稍后再试。')
  })

  it('serves Step 3 hints locally without any API configuration', async () => {
    const question = experimentQuestions('倍数份数关系')[0]!
    await expect(generateStep3Hint(question, 'full_support', 'adaptive_v2'))
      .resolves.toBe(deterministicStep3Hint(question, 'full_support'))
    await expect(generateStep3Hint(question, 'partial', 'adaptive_v2'))
      .resolves.toBe(deterministicStep3Hint(question, 'partial'))
    await expect(generateStep3Hint(question, 'minimal', 'fixed_fading'))
      .resolves.toBe(deterministicStep3Hint(question, 'minimal'))
    await expect(generateStep3Hint(question, 'none', 'adaptive_v2')).resolves.toBe('')
    await expect(generateStep3Hint(question, 'full_support', 'no_ai')).resolves.toBe('')
  })
})
