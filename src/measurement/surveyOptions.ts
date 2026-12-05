export type SurveyOption = { code: string; value: 1 | 2 | 3 | 4 | 5; label: string }

export const AI_CONTRIBUTION_OPTIONS: SurveyOption[] = [
  { code: 'entirely_ai', value: 1, label: '几乎都是 AI 帮我完成的' },
  { code: 'mostly_ai', value: 2, label: '大部分是 AI 帮我完成的' },
  { code: 'shared_equally', value: 3, label: '我和 AI 完成得差不多' },
  { code: 'mostly_self', value: 4, label: '大部分是我自己完成的' },
  { code: 'entirely_self', value: 5, label: '几乎都是我自己完成的' },
]

export const NO_AI_CONTRIBUTION_OPTIONS: SurveyOption[] = [
  { code: 'not_independent', value: 1, label: '几乎不能自己完成' },
  { code: 'slightly_independent', value: 2, label: '只有少部分是自己完成的' },
  { code: 'partly_independent', value: 3, label: '大约一半是自己完成的' },
  { code: 'mostly_independent', value: 4, label: '大部分是自己完成的' },
  { code: 'fully_independent', value: 5, label: '几乎全部是自己完成的' },
]

export const DIFFICULTY_OPTIONS: SurveyOption[] = [
  { code: 'very_easy', value: 1, label: '非常容易' },
  { code: 'easy', value: 2, label: '比较容易' },
  { code: 'moderate', value: 3, label: '难度一般' },
  { code: 'hard', value: 4, label: '比较困难' },
  { code: 'very_hard', value: 5, label: '非常困难' },
]

export const POST_FADE_OPTIONS: SurveyOption[] = [
  { code: 'needed_much_help', value: 1, label: '我还需要很多帮助' },
  { code: 'needed_some_help', value: 2, label: '我还需要一些帮助' },
  { code: 'partly_uncertain', value: 3, label: '我有些地方不太确定' },
  { code: 'mostly_independent', value: 4, label: '我大部分可以自己完成' },
  { code: 'fully_independent', value: 5, label: '我完全可以自己完成' },
]
