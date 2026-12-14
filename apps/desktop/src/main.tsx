import { createRoot } from 'react-dom/client'
import { demoTeacher, studyStore, studioPort } from './adapters'
import { Shell, Thread, startVisualCheck } from './ui'
import './ui/theme.css'

const teacher = demoTeacher()
const mode = import.meta.env.VITE_PRENTIS_MODE === 'demo' ? 'demo' : 'local'
const container = document.getElementById('root')!

async function start() {
  if (import.meta.env.DEV && mode === 'local') {
    try {
      await startVisualCheck(studioPort)
    } catch (error) {
      console.warn('Prentis visual check could not start', error)
    }
  }
  createRoot(container).render(
    <Shell mode={mode} teacher={teacher} store={studyStore} studio={studioPort}>
      <Thread teacher={teacher} />
    </Shell>,
  )
}

void start()
