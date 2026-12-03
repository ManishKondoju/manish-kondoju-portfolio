import { useEffect, useState } from 'react'
import { FluidScene } from './FluidScene'

// WorldScene used to mount here. Hiding it changed 0 of 19.4M pixels across
// every viewport of the page - each section paints an opaque background over
// it - so it was a full-size three.js canvas drawing every frame unseen. The
// fluid replaces it, and the sections now let the backdrop through.

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas')
    return !!(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
  } catch {
    return false
  }
}

/**
 * Mounts the page-wide world. This has to live outside #smooth-wrapper: the
 * smoother transforms its content, and a position:fixed element inside a
 * transformed ancestor is positioned against that ancestor instead of the
 * viewport - it would scroll away with the page.
 */
export function WorldBackdrop() {
  const [ready, setReady] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [tabVisible, setTabVisible] = useState(true)

  const [touch, setTouch] = useState(false)

  useEffect(() => {
    if (!supportsWebGL()) return
    // Phones and tablets get the ink too, but as one painted frame rather than
    // a running loop. The old rule kept phones on bare paper to save battery
    // and load time; a single draw costs neither, and there is no three.js to
    // load now.
    //
    // Keyed on a touch-first pointer, not on width. A width cut-off froze the
    // ink in any desktop window under 900px - a narrow browser or a side pane
    // is not a phone, and has no battery reason to stand still.
    setTouch(window.matchMedia('(pointer: coarse)').matches)
    setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    const onVis = () => setTabVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [ready])

  if (!ready) return null

  return (
    <div className="world-scene" aria-hidden="true">
      <FluidScene still={reducedMotion || touch || !tabVisible} />
    </div>
  )
}
