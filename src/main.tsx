import { Component, StrictMode, useCallback, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas } from '@react-three/fiber'
import { control, hold, setDay, subscribe, toggleSound, useControl } from './control'
import { LOW, STILL, Scene } from './Scene'
import { setSound } from './sound'
import './index.css'

// The still picture and both links are plain HTML in index.html. This adds the moving sea on top of them,
// and takes itself away again if the device cannot carry it.
const webgl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })
    const card = gl?.getExtension('WEBGL_debug_renderer_info')
    const drawnBy = gl && String(gl.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!drawnBy && !/swiftshader|llvmpipe|softpipe|basic render|software/i.test(drawnBy) // these take seconds per frame
  } catch {
    return false
  }
})()

class Guard extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  componentDidCatch() {
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

const CURSOR = { '': 'default', sky: 'grab', sea: 'pointer', sand: 'crosshair' }
const clock = (dial: number) => {
  const m = Math.round(toClock(dial) * 60) % 1440
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}

function Controls() {
  const day = useControl((c) => c.target)
  const holding = useControl((c) => c.holding)
  const sound = useControl((c) => c.sound)
  const waveUsed = useControl((c) => c.waveUsed)
  return (
    <>
      <label className="chip time">
        Time
        <input type="range" min={0} max={24} step={0.25} value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="Time of day" aria-valuetext={clock(day)} />
      </label>
      <div className="chip sea">
        <button
          type="button"
          className={waveUsed && !holding ? 'wave used' : 'wave'}
          data-on={holding}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            hold(true)
          }}
          onPointerUp={() => hold(false)}
          onPointerCancel={() => hold(false)}
          onKeyDown={(e) => {
            if (e.key !== ' ' && e.key !== 'Enter') return
            e.preventDefault()
            if (!e.repeat) hold(true)
          }}
          onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && hold(false)}
          onBlur={() => hold(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          Hold the sea
        </button>
        <button
          type="button"
          aria-pressed={sound}
          aria-label="Sound of the sea"
          title="Sound of the sea"
          onClick={() => {
            toggleSound()
            setSound(control.sound, STILL)
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
            <path d={sound ? 'M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.3a8 8 0 0 1 0 11.4' : 'M16 9.5l5 5M21 9.5l-5 5'} />
          </svg>
        </button>
      </div>
    </>
  )
}

function App() {
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(!webgl)
  const cursor = useControl((c) => (c.dragging ? 'grabbing' : CURSOR[c.hover]))
  const onReady = useCallback(() => setReady(true), [])
  const onFail = useCallback(() => {
    setFailed(true)
    if (control.sound) toggleSound()
    setSound(false, STILL)
  }, [])
  useEffect(() => {
    // one picture at a time for screen readers
    document.getElementById('still')!.ariaHidden = String(ready && !failed)
  }, [ready, failed])
  useEffect(() => {
    if (!failed) return
    const follow = () => showStill(control.target)
    follow()
    return subscribe(follow)
  }, [failed])
  if (failed) return null
  return (
    <Guard onFail={onFail}>
      <div className={ready ? 'stage ready' : 'stage'} style={{ cursor }}>
        <Canvas
          flat
          linear
          dpr={LOW ? [1, 1.5] : [1, 1.25]} // the paint filter softens finer pixels away
          frameloop={STILL ? 'demand' : 'always'}
          gl={{ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }}
          role="img"
          aria-label="Low waves curling and breaking on a beach, with the castle, the footbridge and the town of Fuengirola along the shore, and Juan Alberto Palavecino Constantin, Product Engineer, written in the sand. You can draw in the sand too; the sea wipes it away."
        >
          <Scene onReady={onReady} onFail={onFail} />
        </Canvas>
      </div>
      {ready && <Controls />}
    </Guard>
  )
}

Object.assign(window, { marea: { control, setDay, hold } }) // for tools/capture.mjs
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
