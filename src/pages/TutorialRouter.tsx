import Tutorial from './Tutorial'
import V2Tutorial from './V2Tutorial'
import { useLearningStore } from '../store/learningStore'

export default function TutorialRouter() {
  const condition = useLearningStore((state) => state.condition)
  return condition === 'adaptive_v2' || condition === 'fixed_fading' ? <V2Tutorial /> : <Tutorial />
}
