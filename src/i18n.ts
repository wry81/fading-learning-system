import { useState } from 'react'

import type { QuestionData } from './data/questions'

export type Language = 'zh' | 'en'

const LANGUAGE_KEY = 'fading-learning-language'

export function getInitialLanguage(): Language {
  const query = new URLSearchParams(window.location.search).get('lang')
  let language: Language
  if (query === 'en' || query === 'zh') {
    window.localStorage.setItem(LANGUAGE_KEY, query)
    language = query
  } else {
    language = window.localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'zh'
  }
  document.documentElement.lang = language === 'en' ? 'en' : 'zh-CN'
  return language
}

export function useLanguage() {
  const [language, setLanguageState] = useState<Language>(getInitialLanguage)
  const setLanguage = (next: Language) => {
    window.localStorage.setItem(LANGUAGE_KEY, next)
    document.documentElement.lang = next === 'en' ? 'en' : 'zh-CN'
    setLanguageState(next)
  }
  return { language, isEnglish: language === 'en', setLanguage }
}

type QuestionEnglish = {
  subject: string
  content: string
  baseLabel: string
  largerLabel: string
  answerLabels: string[]
  unit: string
}

const ENGLISH_QUESTIONS: Record<string, QuestionEnglish> = {
  tutorial1: { subject: 'Practice Problem', content: 'Xiaoming and Xiaohong have 24 candies altogether. Xiaohong has twice as many candies as Xiaoming. How many candies does each child have?', baseLabel: 'Xiaoming', largerLabel: 'Xiaohong', answerLabels: ['Xiaoming', 'Xiaohong'], unit: 'candies' },
  m001: { subject: 'Multiplicative Relationship · Sum', content: 'Xiaoyu and Xiaojie have 48 cards altogether. Xiaojie has 3 times as many cards as Xiaoyu. How many cards does each child have?', baseLabel: 'Xiaoyu', largerLabel: 'Xiaojie', answerLabels: ['Xiaoyu', 'Xiaojie'], unit: 'cards' },
  m002: { subject: 'Multiplicative Relationship · Difference', content: 'The older brother has 3 times as many stamps as the younger brother. He has 28 more stamps than the younger brother. How many stamps does each brother have?', baseLabel: 'Younger brother', largerLabel: 'Older brother', answerLabels: ['Younger brother', 'Older brother'], unit: 'stamps' },
  m003: { subject: 'Multiplicative Relationship · Sum', content: 'In the school science club, there are twice as many Grade 5 students as Grade 4 students. There are 45 students altogether. How many students from each grade joined?', baseLabel: 'Grade 4', largerLabel: 'Grade 5', answerLabels: ['Grade 4', 'Grade 5'], unit: 'students' },
  m004: { subject: 'Multiplicative Relationship · Difference', content: 'The red ribbon is 4 times as long as the blue ribbon. The red ribbon is 36 cm longer than the blue ribbon. How long is each ribbon?', baseLabel: 'Blue ribbon', largerLabel: 'Red ribbon', answerLabels: ['Blue ribbon', 'Red ribbon'], unit: 'cm' },
  m005: { subject: 'Multiplicative Relationship · Sum', content: 'There are 70 books on two shelves altogether. The upper shelf has 4 times as many books as the lower shelf. How many books are on each shelf?', baseLabel: 'Lower shelf', largerLabel: 'Upper shelf', answerLabels: ['Lower shelf', 'Upper shelf'], unit: 'books' },
  m006: { subject: 'Multiplicative Relationship · Difference', content: 'A basket has 5 times as many apples as pears. There are 48 more apples than pears. How many apples and pears are there?', baseLabel: 'Pears', largerLabel: 'Apples', answerLabels: ['Pears', 'Apples'], unit: 'pieces' },
  m007: { subject: 'Multiplicative Relationship · Sum', content: 'Xiaolin and Xiaoyu saved 84 yuan altogether. Xiaolin saved 6 times as much as Xiaoyu. How much did each child save?', baseLabel: 'Xiaoyu', largerLabel: 'Xiaolin', answerLabels: ['Xiaoyu', 'Xiaolin'], unit: 'yuan' },
  m008: { subject: 'Multiplicative Relationship · Difference', content: 'The science museum welcomed 5 times as many students in the morning as in the afternoon. It welcomed 72 more students in the morning. How many students came in the morning and afternoon?', baseLabel: 'Afternoon', largerLabel: 'Morning', answerLabels: ['Afternoon', 'Morning'], unit: 'students' },
}

export function questionText(question: QuestionData, language: Language): QuestionEnglish {
  if (language === 'en' && ENGLISH_QUESTIONS[question.id]) return ENGLISH_QUESTIONS[question.id]!
  return {
    subject: question.subject,
    content: question.content,
    baseLabel: question.baseLabel,
    largerLabel: question.largerLabel,
    answerLabels: question.answerLabels,
    unit: question.answerUnits[0] ?? '',
  }
}
