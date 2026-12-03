import { useEffect, useRef } from 'react'

/**
 * Blue ink drifting through paper, behind the whole page.
 *
 * One fragment shader on one oversized triangle - no three.js, no scene graph.
 * The look is domain warping: a fractal noise field sampled through two offset
 * copies of itself, which folds plain noise into smoke.
 *
 * The colour ramp's stops are set from the noise field's MEASURED spread (p10
 * 0.20, median 0.34, p90 0.53), not picked by eye. Picked stops sat above 0.6,
 * a range almost no pixel ever reaches, so the bright plumes never appeared.
 *
 * Cost is kept low on purpose. It renders at half the viewport's CSS size and
 * the browser upscales it - smoke has no hard edges, so the upscale is
 * invisible and the fill rate is a quarter of full size. It is also capped at
 * 30fps; ink this slow is indistinguishable from 60.
 */

// Paper (--void), then three ink tones in the shirt's blue, light to dark.
const PALETTE = ['#efebe8', '#e3e6ef', '#a9c3ec', '#5c8fd8']

const SCALE = 0.5
const FRAME_MS = 1000 / 30
// Ink speed. The field is sampled at time * DRIFT, so this sets how fast the
// smoke turns over - slow enough to read as weather, not as animation.
const DRIFT = 0.045

const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`

const FRAG = `
precision highp float;
uniform vec2 res;
uniform float t;
uniform vec3 c0, c1, c2, c3;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

// Each octave is rotated, which breaks up the axis-aligned streaks plain
// fractal noise shows.
const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = R * p * 2.02; a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / res;
  vec2 p = (gl_FragCoord.xy - 0.5 * res) / res.y * 1.6;
  float s = t;

  vec2 q = vec2(fbm(p + s), fbm(p + vec2(5.2, 1.3) - s * 0.8));
  vec2 r = vec2(fbm(p + 3.6 * q + vec2(1.7, 9.2) + s * 1.4), fbm(p + 3.6 * q + vec2(8.3, 2.8) - s * 1.1));
  float f = fbm(p + 3.2 * r);

  float a = smoothstep(0.17, 0.31, f);
  float b = smoothstep(0.30, 0.47, f) * (0.7 + 0.6 * smoothstep(0.40, 0.50, length(q) * 0.7071));
  float h = smoothstep(0.45, 0.62, f) * smoothstep(0.40, 0.68, r.x);
  vec3 col = mix(c0, c1, a);
  col = mix(col, c2, clamp(b, 0.0, 1.0));
  col = mix(col, c3, h);
  col = mix(col, c0, smoothstep(0.55, 1.25, length(uv - 0.5) * 1.35) * 0.55);
  // Half an 8-bit step of noise, so the long pale gradients do not band.
  col += (hash(gl_FragCoord.xy + t) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

export function FluidScene({ still }: { still: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Read inside the loop, so toggling it does not tear down the GL context.
  const stillRef = useRef(still)
  const wakeRef = useRef<() => void>(() => {})

  useEffect(() => {
    stillRef.current = still
    if (!still) wakeRef.current()
  }, [still])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      powerPreference: 'low-power',
    })
    // A context lost to the GPU (driver reset, too many contexts) leaves the
    // plain paper, which is the same page without the ink.
    if (!gl || gl.isContextLost()) return

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader')
      return sh
    }

    let prog: WebGLProgram
    try {
      prog = gl.createProgram()!
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT))
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG))
      gl.linkProgram(prog)
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link')
    } catch {
      // A driver that refuses the shader leaves the plain paper behind it,
      // which is the same page minus the ink.
      return
    }
    gl.useProgram(prog)

    // One triangle large enough to cover the viewport; cheaper than a quad.
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

    ;['c0', 'c1', 'c2', 'c3'].forEach((name, i) =>
      gl.uniform3fv(gl.getUniformLocation(prog, name), rgb(PALETTE[i])),
    )
    const uRes = gl.getUniformLocation(prog, 'res')
    const uT = gl.getUniformLocation(prog, 't')

    const fit = () => {
      const w = Math.max(1, Math.round(window.innerWidth * SCALE))
      const h = Math.max(1, Math.round(window.innerHeight * SCALE))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
        gl.viewport(0, 0, w, h)
      }
    }

    // Time only advances while it is running, so pausing (reduced motion,
    // a hidden tab) and resuming carries on from the same smoke rather than
    // jumping to wherever the wall clock has got to.
    let elapsed = 0
    let last = 0
    let raf = 0
    let lastDraw = -Infinity

    const draw = () => {
      fit()
      gl.uniform2f(uRes, canvas.width, canvas.height)
      gl.uniform1f(uT, (elapsed / 1000) * DRIFT)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    const tick = (now: number) => {
      if (stillRef.current) {
        raf = 0
        return
      }
      if (last) elapsed += Math.min(now - last, 100)
      last = now
      if (now - lastDraw >= FRAME_MS) {
        lastDraw = now
        draw()
      }
      raf = requestAnimationFrame(tick)
    }

    wakeRef.current = () => {
      if (raf) return
      last = 0
      raf = requestAnimationFrame(tick)
    }

    // Always paint one frame, so a still page still has its ink.
    draw()
    if (!stillRef.current) raf = requestAnimationFrame(tick)

    const onResize = () => {
      if (stillRef.current) draw()
    }
    window.addEventListener('resize', onResize)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      wakeRef.current = () => {}
      // Free what this run made, but never the context itself. StrictMode
      // mounts every effect twice in dev and the second run gets this same
      // canvas back; losing the context here handed it a dead one, every GL
      // call after that was a silent no-op, and the dev server showed no ink
      // at all. The production build never double-mounts, so it hid there.
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
    }
  }, [])

  return <canvas ref={canvasRef} className="world-scene-canvas" />
}
