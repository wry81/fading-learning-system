import Home from './Home'
import V2Home from './V2Home'
import { useLearningStore } from '../store/learningStore'

export default function HomeRouter() {
  const condition = useLearningStore((state) => state.condition)
  return condition === 'adaptive_v2' || condition === 'fixed_fading' ? <V2Home /> : <Home />
}
