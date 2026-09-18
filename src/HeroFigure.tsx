import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

/**
 * The hero figure: a four-pose image sequence scrubbed by scroll, with eyes
 * that track the cursor.
 *
 * The four source renders were not a sequence - three were close-ups and the
 * fourth a full-body shot whose head measured 1.42x smaller - so playing them
 * in order jumped rather than animated. Each frame is registered offline onto
 * a common head (found from the row-width profile: hair widens, neck pinches,
 * shoulders widen again) so only the arms differ between them.
 *
 * The heads were separate renders too, differing across ~18% of their pixels,
 * which made the face morph during the crossfade. So every frame wears the
 * same head, composited above the collar - which also means the iris work
 * below still applies, to all four.
 *
 * The irises were painted out of the source image offline and the eye whites
 * reconstructed, so what moves here is drawn on top in SVG. Each iris is
 * clipped to its own eye opening (traced from the image), which is what stops
 * it sliding onto the eyelid or out through the glasses frame at the extremes.
 *
 * Skipped entirely on coarse pointers and under reduced motion - there is no
 * cursor to follow on a touch screen, and the static figure reads fine.
 */

const FIG = { w: 1122, h: 1402 }

// Folded to open. Scrubbed, so scrolling back up folds them again.
const FRAMES = ['/hero-seq/0.webp', '/hero-seq/1.webp', '/hero-seq/2.webp', '/hero-seq/3.webp']

const EYES = [
  { id: 'l', cx: 478.2, cy: 495.0, r: 34.4, clip: '431.0,454.6 432.9,453.6 434.9,451.7 436.9,450.7 438.8,448.7 440.8,447.7 442.8,446.7 444.7,445.8 446.7,444.8 448.7,443.8 450.6,442.8 452.6,441.8 454.6,441.8 456.6,441.8 458.5,441.8 460.5,441.8 462.5,441.8 464.4,441.8 466.4,441.8 468.4,441.8 470.3,441.8 472.3,441.8 474.3,441.8 476.2,441.8 478.2,441.8 480.2,441.8 482.1,441.8 484.1,441.8 486.1,441.8 488.0,441.8 490.0,441.8 492.0,441.8 493.9,442.8 495.9,442.8 497.9,443.8 499.8,444.8 501.8,445.8 503.8,447.7 505.8,448.7 507.7,449.7 509.7,451.7 511.7,453.6 513.6,454.6 515.6,456.6 517.6,458.6 519.5,461.5 521.5,465.4 523.5,468.4 525.4,473.3 527.4,483.2 527.4,490.0 525.4,500.9 523.5,504.8 521.5,536.3 519.5,538.3 517.6,539.2 515.6,541.2 513.6,542.2 511.7,543.2 509.7,544.2 507.7,545.1 505.8,546.1 503.8,547.1 501.8,547.1 499.8,547.1 497.9,547.1 495.9,547.1 493.9,547.1 492.0,547.1 490.0,547.1 488.0,547.1 486.1,547.1 484.1,547.1 482.1,547.1 480.2,547.1 478.2,547.1 476.2,547.1 474.3,547.1 472.3,547.1 470.3,547.1 468.4,547.1 466.4,547.1 464.4,547.1 462.5,547.1 460.5,547.1 458.5,547.1 456.6,547.1 454.6,547.1 452.6,547.1 450.6,547.1 448.7,547.1 446.7,547.1 444.7,547.1 442.8,547.1 440.8,547.1 438.8,547.1 436.9,547.1 434.9,547.1 432.9,547.1 431.0,546.1' },
  { id: 'r', cx: 664.2, cy: 478.2, r: 32.5, clip: '629.7,466.4 631.7,442.8 633.7,435.9 635.6,435.9 637.6,435.9 639.6,435.9 641.5,435.9 643.5,435.9 645.5,435.9 647.4,435.9 649.4,435.9 651.4,435.9 653.4,435.9 655.3,435.9 657.3,435.9 659.3,435.9 661.2,435.9 663.2,435.9 665.2,435.9 667.1,435.9 669.1,435.9 671.1,435.9 673.0,435.9 675.0,435.9 677.0,435.9 678.9,435.9 680.9,435.9 682.9,435.9 684.8,435.9 686.8,435.9 688.8,435.9 690.7,435.9 692.7,435.9 694.7,435.9 696.6,435.9 698.6,435.9 700.6,435.9 702.6,435.9 704.5,435.9 706.5,435.9 708.5,435.9 710.4,435.9 712.4,435.9 714.4,435.9 716.3,435.9 718.3,436.9 720.3,439.9 720.3,525.5 718.3,525.5 716.3,525.5 714.4,525.5 712.4,525.5 710.4,525.5 708.5,525.5 706.5,525.5 704.5,525.5 702.6,525.5 700.6,525.5 698.6,525.5 696.6,525.5 694.7,525.5 692.7,525.5 690.7,525.5 688.8,525.5 686.8,525.5 684.8,525.5 682.9,525.5 680.9,525.5 678.9,525.5 677.0,525.5 675.0,525.5 673.0,525.5 671.1,525.5 669.1,525.5 667.1,525.5 665.2,523.5 663.2,522.5 661.2,521.5 659.3,519.6 657.3,517.6 655.3,516.6 653.4,514.6 651.4,514.6 649.4,513.7 647.4,511.7 645.5,508.7 643.5,507.8 641.5,505.8 639.6,504.8 637.6,502.8 635.6,499.9 633.7,497.9 631.7,494.0 629.7,490.0' },
]

// How far an iris may leave centre, in image units. Kept well inside the
// sclera so the eye never reads as "escaping" the socket.
const TRAVEL_X = 13
const TRAVEL_Y = 9

export function HeroFigure() {
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const fine = window.matchMedia('(pointer: fine)').matches
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!fine || still || !root.current) return

    const groups = EYES.map((e) =>
      root.current!.querySelector<SVGGElement>(`[data-eye="${e.id}"]`),
    ).filter(Boolean) as SVGGElement[]
    if (groups.length !== EYES.length) return

    const movers = groups.map((el) => ({
      x: gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3' }),
      y: gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3' }),
    }))

    const onMove = (event: PointerEvent) => {
      const box = root.current?.getBoundingClientRect()
      if (!box) return
      // Measured from the face rather than the viewport centre, so the gaze
      // reads as aimed at the cursor instead of merely drifting with it.
      const originX = box.left + box.width * 0.5
      const originY = box.top + box.height * 0.28
      const nx = gsap.utils.clamp(-1, 1, (event.clientX - originX) / (window.innerWidth * 0.4))
      const ny = gsap.utils.clamp(-1, 1, (event.clientY - originY) / (window.innerHeight * 0.4))
      movers.forEach((m) => {
        m.x(nx * TRAVEL_X)
        m.y(ny * TRAVEL_Y)
      })
    }
    const recentre = () => movers.forEach((m) => { m.x(0); m.y(0) })

    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('mouseleave', recentre)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('mouseleave', recentre)
    }
  }, [])

  // Scrub the sequence with scroll.
  useEffect(() => {
    const el = root.current
    if (!el) return
    const imgs = [...el.querySelectorAll<HTMLImageElement>('[data-frame]')]
    if (imgs.length !== FRAMES.length) return

    // Cross-dissolve, so four poses read as one continuous movement rather than
    // four jump cuts. The head is identical in every frame, so only the arms
    // ever dissolve.
    //
    // The outgoing frame stays fully opaque and only the incoming one fades up.
    // Fading both to 0.5 seems symmetrical but these are cut-outs stacked over
    // the page: 0.5 over 0.5 composites to 75% coverage, so mid-transition he
    // turned translucent and the section behind showed through him.
    const show = (pos: number) => {
      const base = Math.min(imgs.length - 1, Math.floor(pos))
      const frac = pos - base
      imgs.forEach((img, i) => {
        gsap.set(img, { opacity: i === base ? 1 : i === base + 1 ? frac : 0 })
      })
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      show(0)
      return
    }

    // 320px, because he is anchored to the hero's bottom edge and is half off
    // the top of the screen by about 300px of scroll. Running the sequence
    // past that point would animate him where nobody can see him.
    const proxy = { p: 0 }
    const tween = gsap.fromTo(
      proxy,
      { p: 0 },
      {
        p: 1,
        ease: 'none',
        onUpdate: () => show(proxy.p * (FRAMES.length - 1)),
        scrollTrigger: {
          trigger: '.hero',
          start: 'top top',
          end: '+=320',
          scrub: 0.6,
          invalidateOnRefresh: true,
        },
      },
    )
    show(0)

    return () => {
      tween.scrollTrigger?.kill()
      tween.kill()
    }
  }, [])

  return (
    <div className="hero-figure" ref={root}>
      <div className="hero-figure-seq">
        {FRAMES.map((src, i) => (
          <img
            key={src}
            src={src}
            data-frame={i}
            width={FIG.w}
            height={FIG.h}
            alt=""
            fetchPriority="high"
            decoding="async"
          />
        ))}
      </div>
      <svg
        className="hero-figure-eyes"
        viewBox={`0 0 ${FIG.w} ${FIG.h}`}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <radialGradient id="hf-iris" cx="42%" cy="35%" r="72%">
            <stop offset="0%" stopColor="#8a4a31" />
            <stop offset="58%" stopColor="#612f20" />
            <stop offset="100%" stopColor="#3d1d14" />
          </radialGradient>
          {EYES.map((e) => (
            <clipPath id={`hf-clip-${e.id}`} key={e.id}>
              <polygon points={e.clip} />
            </clipPath>
          ))}
        </defs>

        {EYES.map((e) => (
          <g clipPath={`url(#hf-clip-${e.id})`} key={e.id}>
            <g data-eye={e.id}>
              <circle cx={e.cx} cy={e.cy} r={e.r} fill="url(#hf-iris)" />
              <circle
                cx={e.cx}
                cy={e.cy}
                r={e.r}
                fill="none"
                stroke="#47251a"
                strokeOpacity="0.85"
                strokeWidth={e.r * 0.1}
              />
              <circle cx={e.cx} cy={e.cy} r={e.r * 0.42} fill="#040202" />
              <ellipse
                cx={e.cx + e.r * 0.34}
                cy={e.cy - e.r * 0.42}
                rx={e.r * 0.19}
                ry={e.r * 0.14}
                fill="#ffffff"
                opacity="0.96"
                transform={`rotate(-20 ${e.cx + e.r * 0.34} ${e.cy - e.r * 0.42})`}
              />
            </g>
          </g>
        ))}
      </svg>
    </div>
  )
}
