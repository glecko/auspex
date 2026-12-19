import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { TvView } from '../../core/tvView'
import '../../preload/api'
import '../shared/fonts.css'
import { TvStage } from '../shared/TvStage'

function Tv() {
  const [view, setView] = useState<TvView>({ mode: 'black' })
  useEffect(() => {
    window.auspexTv.onView(setView)
    void window.auspexTv.get().then(setView)
  }, [])
  return (
    <div style={{ width: '100vw', height: '100vh', cursor: 'none' }}>
      <TvStage view={view} sound />
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Tv />)
