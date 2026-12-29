// The name as a hand writes it: joined letters, each word one stroke, lifting only where a hand would.
// size: of the letters. at: where the line starts, across and down, in letters of the name.
const LINES = [
  { text: 'Juan Alberto', size: 1, at: [0.35, 0] },
  { text: 'Palavecino Constantin', size: 1, at: [0, -2.8] },
  { text: 'Product Engineer', size: 0.6, at: [0.4, -5] },
]

// Points a finger passes through. Baseline 0, small letters 1 high. Every letter starts where the one
// before it left off. x: added once the word is done (bars, dots). cut: the finger lifts after it.
// then: a second stroke that runs on into the next letter.
type Letter = { w: number; p: number[]; x?: number[]; cut?: true; then?: number[] }
const LETTERS: Record<string, Letter> = {
  J: { w: 1.18, p: [0.12, 1.7, 0.42, 1.93, 0.8, 1.97, 1.14, 1.9, 0.88, 1.9, 0.82, 1.2, 0.76, 0.25, 0.52, -0.34, 0.16, -0.3, 0.14, 0.02, 0.55, 0.22, 1.02, 0.42] },
  A: { w: 1.34, p: [0, 0.02, 0.3, 0.95, 0.6, 1.92, 0.72, 1.94, 0.94, 1, 1.18, 0], then: [0.2, 0.64, 0.7, 0.6, 1.18, 0.66] },
  P: { w: 1.12, p: [0.17, 1.86, 0.15, 1, 0.12, 0, 0.14, 0.9, 0.06, 1.7, 0.46, 2.02, 0.96, 1.8, 0.94, 1.3, 0.58, 1, 0.18, 0.98], cut: true },
  C: { w: 1.24, p: [1.14, 1.58, 0.88, 1.95, 0.42, 1.82, 0.08, 1.1, 0.16, 0.36, 0.56, -0.02, 0.98, 0.14] },
  E: { w: 1.12, p: [1.02, 1.7, 0.74, 1.97, 0.36, 1.88, 0.28, 1.45, 0.54, 1.12, 0.86, 1.08, 0.42, 1.02, 0.1, 0.6, 0.2, 0.1, 0.6, -0.03, 1.02, 0.22] },
  a: { w: 1.02, p: [0.1, 0.6, 0.34, 0.94, 0.72, 0.9, 0.42, 1, 0.1, 0.66, 0.1, 0.22, 0.34, 0, 0.64, 0.24, 0.8, 0.92, 0.79, 0.35, 0.95, 0.02] },
  b: { w: 0.98, p: [0.22, 1, 0.38, 1.75, 0.26, 2.05, 0.13, 1.7, 0.12, 0.2, 0.14, 0.5, 0.4, 0.92, 0.72, 0.78, 0.78, 0.3, 0.5, -0.02, 0.22, 0.08, 0.55, -0.03, 0.88, 0.08] },
  c: { w: 1, p: [0.1, 0.6, 0.32, 0.94, 0.68, 0.86, 0.4, 1, 0.1, 0.66, 0.12, 0.2, 0.4, 0, 0.72, 0.14] },
  d: { w: 1.02, p: [0.1, 0.6, 0.34, 0.94, 0.7, 0.88, 0.42, 1, 0.1, 0.66, 0.1, 0.22, 0.34, 0, 0.62, 0.24, 0.82, 1.1, 0.9, 2.04, 0.82, 1.1, 0.79, 0.3, 0.95, 0.02] },
  e: { w: 0.86, p: [0.12, 0.3, 0.5, 0.5, 0.72, 0.8, 0.46, 1.02, 0.16, 0.7, 0.14, 0.25, 0.42, 0, 0.76, 0.12] },
  g: { w: 1, p: [0.1, 0.6, 0.34, 0.94, 0.72, 0.9, 0.42, 1, 0.1, 0.66, 0.12, 0.26, 0.36, 0.06, 0.62, 0.28, 0.8, 0.92, 0.79, 0.1, 0.66, -0.66, 0.36, -0.76, 0.22, -0.5, 0.52, -0.16, 0.94, 0.1] },
  i: { w: 0.5, p: [0.14, 0.94, 0.13, 0.3, 0.24, 0.02, 0.4, 0.06], x: [0.18, 1.44, 0.22, 1.5] },
  l: { w: 0.58, p: [0.24, 1, 0.42, 1.75, 0.3, 2.06, 0.16, 1.7, 0.14, 0.5, 0.24, 0.03, 0.44, 0.05] },
  n: { w: 1.02, p: [0.1, 0.9, 0.16, 0.94, 0.15, 0.05, 0.2, 0.55, 0.46, 0.97, 0.74, 0.86, 0.77, 0.2, 0.94, 0.01] },
  o: { w: 0.94, p: [0.1, 0.6, 0.3, 0.94, 0.52, 1, 0.3, 0.94, 0.1, 0.6, 0.14, 0.15, 0.42, 0, 0.72, 0.2, 0.8, 0.62, 0.6, 0.96, 0.44, 0.98] },
  r: { w: 0.78, p: [0.1, 0.9, 0.16, 0.95, 0.15, 0.05, 0.2, 0.55, 0.4, 0.92, 0.68, 0.88] },
  s: { w: 0.78, p: [0.14, 0.6, 0.3, 0.92, 0.6, 0.88, 0.34, 1, 0.16, 0.78, 0.36, 0.54, 0.58, 0.3, 0.42, 0.02, 0.1, 0.06, 0.4, -0.02, 0.7, 0.1] },
  t: { w: 0.7, p: [0.24, 1, 0.3, 1.6, 0.27, 0.9, 0.26, 0.25, 0.4, 0, 0.62, 0.08], x: [0, 1.12, 0.32, 1.17, 0.7, 1.12] },
  u: { w: 0.98, p: [0.12, 0.92, 0.1, 0.4, 0.26, 0.03, 0.5, 0.06, 0.74, 0.42, 0.82, 0.95, 0.8, 0.4, 0.94, 0.03] },
  v: { w: 0.94, p: [0.06, 0.94, 0.2, 0.55, 0.4, 0.02, 0.6, 0.5, 0.8, 1], cut: true },
}
const GAP = 0.17
const SPACE = 0.62
const LEAD = 2.8 // between the two lines of the name
const SLANT = 0.2

/** Smooth line through the control points, in even steps. */
function smoothLine(p: number[], step: number) {
  const n = p.length / 2
  const at = (i: number, k: number) => p[Math.min(Math.max(i, 0), n - 1) * 2 + k]
  const out: [number, number][] = []
  for (let i = 0; i < n - 1; i++) {
    const steps = Math.max(2, Math.round(Math.hypot(at(i + 1, 0) - at(i, 0), at(i + 1, 1) - at(i, 1)) / step))
    for (let s = 0; s < steps; s++) {
      const u = s / steps
      const q = (k: number) => {
        const [a, b, c, d] = [at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k)]
        return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
      }
      out.push([q(0), q(1)])
    }
  }
  out.push([at(n - 1, 0), at(n - 1, 1)])
  return out
}

/** A point under the finger: where, how wide it presses (1 = usual) and how deep (0..1). */
export type Touch = [x: number, y: number, width: number, depth: number]

/** The name, one unit wide, and what hangs below it, in the order it is written. */
export function nameStrokes() {
  let seed = 23
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const raw: { points: number[]; size: number }[] = []
  let W = 0
  for (const { text, size, at } of LINES) {
    let x = 0
    for (const word of text.split(' ')) {
      let run: number[] = []
      const later: number[][] = []
      const lift = () => {
        if (run.length) raw.push({ points: run, size })
        run = []
      }
      const rise = (rnd() - 0.5) * 0.12 // no word sits quite on the line
      let climb = 0
      for (const ch of word) {
        const g = LETTERS[ch]
        const big = 1 + (rnd() - 0.5) * 0.14
        climb += (rnd() - 0.45) * 0.05
        const put = (p: number[]) => p.map((v, k) => at[k % 2] + size * (k % 2 ? v * big + rise + climb : v * (0.96 + 0.08 * rnd()) + x + p[k + 1] * SLANT))
        run.push(...put(g.p))
        if (g.x) later.push(put(g.x))
        if (g.cut || g.then) lift()
        if (g.then) run.push(...put(g.then))
        x += g.w + GAP * (0.8 + 0.5 * rnd())
      }
      lift()
      raw.push(...later.map((points) => ({ points, size })))
      x += SPACE / size
    }
    W = Math.max(W, at[0] + size * (x - SPACE / size))
  }
  let t = 0
  const waver = (f: number, k: number) => Math.sin(t * f + k) * 0.6 + Math.sin(t * f * 2.3 + k * 1.7) * 0.4
  const strokes = raw.map(({ points, size }) => {
    const line = smoothLine(points, 0.09 * size)
    return line.map(([a, b], i): Touch => {
      t += 0.09
      const [c, d] = line[Math.min(i + 1, line.length - 1)]
      const [e, f] = line[Math.max(i - 1, 0)]
      const down = (f - d) / (Math.hypot(c - e, d - f) || 1) // a finger leans on the way down and skims on the way up
      const ease = line.length < 6 ? 1 : Math.min(1, 0.62 + i * 0.09, 0.74 + (line.length - 1 - i) * 0.08)
      return [
        (a + waver(1.9, 0) * 0.022 * size) / W,
        (b + waver(1.6, 2) * 0.026 * size) / W,
        (0.93 + 0.17 * down + 0.13 * waver(0.9, 4)) * (0.72 + 0.28 * ease) * size,
        Math.min(1, (0.8 + 0.13 * down + 0.13 * waver(1.3, 1)) * ease) * (size < 1 ? 0.9 : 1),
      ]
    })
  })
  return { strokes, height: (LEAD + 2) / W, top: 2 / W }
}
