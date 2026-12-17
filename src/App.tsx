import { BrowserRouter, Route, Routes } from 'react-router-dom'

import ScrollToTop from './components/ScrollToTop'
import RecordingSyncGate from './components/RecordingSyncGate'
import Completion from './pages/Completion'
import Feedback from './pages/Feedback'
import HomeRouter from './pages/HomeRouter'
import LearningRouter from './pages/LearningRouter'
import Login from './pages/Login'
import TutorialRouter from './pages/TutorialRouter'
import V2Completion from './pages/V2Completion'
import V2Feedback from './pages/V2Feedback'
import V2Reflection from './pages/V2Reflection'

export default function App() {
  return (
    <BrowserRouter
      basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <ScrollToTop />
      <RecordingSyncGate />
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/tutorial" element={<TutorialRouter />} />
        <Route path="/home" element={<HomeRouter />} />
        <Route path="/learning" element={<LearningRouter />} />
        <Route path="/reflection" element={<Feedback />} />
        <Route path="/feedback" element={<Feedback />} />
        <Route path="/completion" element={<Completion />} />
        <Route path="/v2-survey" element={<V2Reflection />} />
        <Route path="/v2-reflection" element={<V2Reflection />} />
        <Route path="/v2-feedback" element={<V2Feedback />} />
        <Route path="/v2-completion" element={<V2Completion />} />
      </Routes>
    </BrowserRouter>
  )
}
