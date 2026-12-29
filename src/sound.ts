// The sound of the sea: real recordings (sources in src/assets/SOUND.md). A calm bed runs all the time, and every
// wave in the picture plays its own break and its own wash back, at three places along the shore.
import bedUrl from './assets/bed.mp3'
import wavesUrl from './assets/waves.mp3'
import { control, toggleSound } from './control'
import { KX, PERIOD, SWASH, boost, landing, runUp, travel, wave } from './waves'

const SPOTS = [
  { x: 1, pan: -0.5, near: 1 },
  { x: 9, pan: 0.1, near: 0.62 },
  { x: 26, pan: 0.6, near: 0.36 },
]
const TICK = 0.05
/** Where each recorded wave sits in waves.mp3: start and length, in seconds. */
const CLIPS = {
  small: [[0.2, 5.0], [5.4, 5.2], [10.8, 4.8], [15.8, 4.8], [20.8, 4.6]],
  wash: [[25.6, 5.0], [30.8, 5.0]],
  big: [[36.0, 5.8], [42.0, 5.3], [47.5, 3.6], [51.3, 5.1]],
}
type Kind = keyof typeof CLIPS

/** Builds the sea into a context. Call the result often, with the wave time t and the audio time now. */
export function buildSea(ctx: BaseAudioContext, end: AudioNode, bed: AudioBuffer, waves: AudioBuffer) {
  // rounds off the rare peak, so nothing ever passes -1 dBFS
  const top = ctx.createWaveShaper()
  top.curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const v = i / 1024 - 1
    const a = Math.abs(v)
    return Math.sign(v) * (a < 0.6 ? a : 0.6 + 0.28 * Math.tanh((a - 0.6) / 0.28))
  })
  top.connect(end)

  // the same calm water twice, at different speeds: together they do not come round again for minutes
  const calm = ctx.createGain()
  const veil = ctx.createBiquadFilter()
  veil.type = 'lowpass'
  veil.frequency.value = 9000
  calm.gain.value = 0.15
  calm.connect(veil).connect(top)
  for (const [rate, from] of [[1, 0], [0.87, 5.3]]) {
    const src = ctx.createBufferSource()
    src.buffer = bed
    src.loop = true
    src.loopStart = 0.1 // clear of the silence an mp3 can start and end with
    src.loopEnd = bed.duration - 0.1
    src.playbackRate.value = rate
    src.connect(calm)
    src.start(0, from)
  }

  const spots = SPOTS.map((s) => {
    const pan = ctx.createStereoPanner()
    pan.pan.value = s.pan
    pan.connect(top)
    return { ...s, pan, broke: new Set<number>(), washed: new Set<number>() }
  })

  const recent: number[] = []
  const between = (a: number, b: number) => a + (b - a) * Math.random()
  /** One recorded wave. soft: fades in over this many seconds. */
  const play = (kind: Kind, out: AudioNode, at: number, loud: number, rate: number, bright: number, soft = 0) => {
    const all = CLIPS[kind]
    const fresh = all.filter(([k]) => !recent.includes(k))
    const [start, length] = (fresh.length ? fresh : all)[Math.floor(Math.random() * (fresh.length || all.length))]
    recent.push(start)
    if (recent.length > 6) recent.shift()
    const src = ctx.createBufferSource()
    const tone = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    src.buffer = waves
    src.playbackRate.value = rate * between(0.93, 1.07)
    tone.type = 'lowpass'
    tone.frequency.value = bright * between(0.85, 1.15)
    tone.Q.value = 0.3
    gain.gain.setValueAtTime(soft ? 0 : loud, at)
    if (soft) gain.gain.linearRampToValueAtTime(loud, at + soft)
    src.connect(tone).connect(gain).connect(out)
    src.start(at, start, length)
    src.onended = () => gain.disconnect()
  }
  /** Made here, not recorded: the low weight a small beach never gives, under a giant only. */
  const weight = (at: number, loud: number) => {
    const b = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
    const d = b.getChannelData(0)
    let v = 0
    for (let i = 0; i < d.length; i++) {
      const s = i / ctx.sampleRate
      v = v * 0.992 + (Math.random() * 2 - 1) * 0.12
      d[i] = v * (1 - Math.exp(-s * 9)) * Math.exp(-s / 0.75) * Math.min(1, (3 - s) * 4)
    }
    const src = ctx.createBufferSource()
    const low = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    src.buffer = b
    low.frequency.value = 95
    gain.gain.value = loud
    src.connect(low).connect(gain).connect(top)
    src.start(at)
  }

  return (t: number, now: number) => {
    // the sea draws its breath while a giant is being held back
    const rising = control.holding ? Math.max(0, ...control.raised.map((h) => h.z)) : 0
    calm.gain.setTargetAtTime(0.15 * (1 + 0.25 * Math.sin(t * 0.31) * Math.sin(t * 0.13)) * (1 - 0.55 * rising), now, 0.5)
    veil.frequency.setTargetAtTime(9000 - 7800 * rising, now, 0.5)
    for (const s of spots) {
      const first = Math.floor((t - KX * s.x) / PERIOD)
      for (let n = first - 1; n <= first + 3; n++) {
        let [size, reach] = wave(n)
        for (const h of control.raised)
          if (h.x === n) {
            const k = h.z * Math.exp(-(((s.x - h.y) / h.w) ** 2))
            size += k * boost(size)
            reach = Math.max(reach, runUp(h, s.x))
          }
        const shore = n * PERIOD + KX * s.x
        const impact = size >= 1.54
          ? shore - travel(landing(size, s.x))
          : shore - travel(1.1 + 2.7 * size ** 0.92) + 0.35 * Math.sqrt(size)
        const down = t - impact
        if (down > -0.28 && down < 1 && !s.broke.has(n)) {
          s.broke.add(n)
          const at = now + 0.02
          if (size < 1.2) play('small', s.pan, at, between(0.38, 0.6) * (size / 0.5) ** 0.7 * s.near, 1.06 - 0.1 * size, 7000 + 5000 * s.near, Math.max(0, between(-0.25, 0.4)))
          else {
            const big = Math.min(size / 4.2, 1.05)
            play('big', s.pan, at, (1.05 + 0.1 * big) * s.near, 1 - 0.2 * big, 5000 + 7000 * s.near)
            play('small', s.pan, at + 0.1, 0.6 * s.near, 0.92, 9000)
            if (size > 2.4) {
              play('big', s.pan, at + between(0.35, 0.6), 0.8 * big * s.near, 0.82, 6000)
              play('big', s.pan, at + between(1.2, 1.7), 0.62 * big * s.near, 0.9, 9000)
              if (s.near === 1) weight(at, 0.55 * big)
            }
          }
        }
        const a = (t - shore) / SWASH // the water has run up and turns back
        if (a > 0.3 && a < 0.5 && !s.washed.has(n)) {
          s.washed.add(n)
          play('wash', s.pan, now + 0.02, between(0.05, 0.1) * (0.5 + reach / 3) * s.near, 0.95, 5000 + 6000 * s.near, 1.1)
        }
      }
      for (const seen of [s.broke, s.washed]) for (const n of seen) if (n < first - 3) seen.delete(n)
    }
  }
}

let ctx: AudioContext | undefined
let out: GainNode
let timer = 0

const load = async (a: AudioContext, url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return a.decodeAudioData(await r.arrayBuffer())
}
/** Fades in, or fades out and then sleeps. */
const fade = (a: AudioContext, on: boolean) => {
  clearTimeout(timer)
  if (on) void a.resume()
  else timer = window.setTimeout(() => void a.suspend(), 1200)
  out.gain.setTargetAtTime(on ? 0.9 : 0, a.currentTime, on ? 0.6 : 0.2)
}

/** Call from a click: browsers only let sound start from one. The recordings are fetched the first time. */
export function setSound(on: boolean, still: boolean) {
  if (ctx) return fade(ctx, on)
  if (!on) return
  const a = (ctx = new AudioContext())
  out = a.createGain()
  out.gain.value = 0
  out.connect(a.destination)
  void a.resume()
  Promise.all([load(a, bedUrl), load(a, wavesUrl)]).then(
    ([bed, waves]) => {
      const set = buildSea(a, out, bed, waves)
      const start = control.time - a.currentTime
      window.setInterval(() => a.state === 'running' && set(still ? start + a.currentTime : control.time, a.currentTime), TICK * 1000)
      document.addEventListener('visibilitychange', () => control.sound && fade(a, !document.hidden))
      fade(a, control.sound && !document.hidden)
    },
    () => {
      // could not be fetched: the button goes back to off, and the next click tries again
      ctx = undefined
      void a.close()
      if (control.sound) toggleSound()
    },
  )
}
