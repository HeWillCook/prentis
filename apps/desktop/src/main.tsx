import { createRoot } from 'react-dom/client'
import { demoTeacher, studyStore, studioPort } from './adapters'
import { Shell, Thread } from './ui'
import '@fontsource-variable/inter'
import './ui/theme.css'

const teacher = demoTeacher()
createRoot(document.getElementById('root')!).render(
  <Shell mode={import.meta.env.VITE_MANYWISE_MODE === 'demo' ? 'demo' : 'local'} teacher={teacher} store={studyStore} studio={studioPort}>
    <Thread teacher={teacher} />
  </Shell>,
)
