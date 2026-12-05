import Learning from './Learning'
import V2Learning from './V2Learning'
import { useLearningStore } from '../store/learningStore'

export default function LearningRouter() {
  const condition = useLearningStore((state) => state.condition)
  return condition === 'adaptive_v2' || condition === 'fixed_fading' ? <V2Learning /> : <Learning />
}
