import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  HalfFloatType,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Texture,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type WebGLRenderer,
} from 'three'
import { beachGeometry, beachMaterial } from './beach'
import { control, hold, setDay, setDragging, setDrawing, setHover, subscribe } from './control'
import { MIRROR_Y } from './glsl'
import { placeMoon, placeSun } from './heavens'
import { fromNoon, light, palette, setPalette, smooth } from './palette'
import { Post } from './post'
import { nameStrokes, type Touch } from './name'
import { Sand, crumbs, type Dab } from './sand'
import { farSeaGeometry, seaGeometry, seaMaterial } from './sea'
import { Foam, Swash, makeNoise } from './sim'
import { castleGeometry, castleMaterial, coastGeometry, coastMaterial } from './coast'
import { lamps, shoreGeometry, townGeometry, townMaterial } from './town'
import { skyGeometry, skyMaterial } from './sky'
import { sprayGeometry, sprayMaterial } from './spray'
import { HEROES, KX, PERIOD, SWASH, boost, crestAt, fillWaves, landing, makeProfiles, runUp, travel, wave } from './waves'

const query = new URLSearchParams(location.search)
export const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches || query.has('still')
export const LOW = query.has('low') || matchMedia('(pointer: coarse)').matches || innerWidth < 800

const NEAR = 0.3
const FAR = 9000
const START = Number(query.get('t') ?? 95) // just after a set: more than a minute of calm sea ahead
const MIRROR_LAYER = 1

// Framing, wide and tall. The name is placed in the picture: where its middle goes and how much of the width it takes.
// turn: how far the lens may look aside and up, in degrees, for a sun or a moon that would only just miss the picture.
const VIEWS = {
  wide: { pos: [0, 1.6, 4.2], yaw: 62, pitch: 6, fov: 42, name: { at: [0.36, -0.5], width: 0.38 }, turn: [9, 2.5], peak: 14, spread: 15 },
  tall: { pos: [0, 1.6, 4.4], yaw: 69, pitch: 8, fov: 56, name: { at: [0.05, -0.44], width: 0.8 }, turn: [1, 5], peak: 26, spread: 23 },
}
const PULL = 6 // hours for half the width of the picture: two or three pulls go round the whole day
const OPEN = 0.12 // how much wider the lens opens when it turns
/** An angle of view, opened that many times wider. */
const wider = (fov: number, times: number) => (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) * times)
const inFrame = (ratio: number) => (ratio < 0.9 ? VIEWS.tall : VIEWS.wide)
const cam = query.get('cam')?.split(',').map(Number) // x,y,z,yaw,pitch,fov: to inspect things up close
if (cam) Object.assign(VIEWS.wide, { pos: cam.slice(0, 3), yaw: cam[3], pitch: cam[4], fov: cam[5] ?? 38 })
const aim = (v: { pos: number[]; yaw: number; pitch: number }, k = 40) => {
  const [a, b] = [(v.yaw * Math.PI) / 180, (v.pitch * Math.PI) / 180]
  return [v.pos[0] + Math.sin(a) * k, v.pos[1] - Math.tan(b) * k, v.pos[2] - Math.cos(a) * k] as [number, number, number]
}

function makeWorld(gl: WebGLRenderer) {
  const noise = { value: makeNoise(gl, LOW ? 1024 : 2048) as Texture }
  const waves: Record<string, IUniform> = {
    uTime: { value: START },
    uDraw: { value: 0 },
    uHero: { value: Array.from({ length: HEROES }, () => new Vector4(-1e4, 0, 0, 13)) },
    uWaves: { value: new Float32Array(32) },
    uProfile: { value: makeProfiles() },
    uEdge: { value: null },
  }
  const swash = new Swash(waves)
  const foam = new Foam(LOW ? 1024 : 2048, waves, noise)
  const sand = LOW ? new Sand([1536, 1024], 0.0107, waves) : new Sand([2048, 1536], 0.0075, waves)
  const mirror = new WebGLRenderTarget(4, 4, { type: HalfFloatType })
  const post = new Post(light.uDay, LOW ? 2 : 4, !LOW, NEAR, FAR)
  const uniforms: Record<string, IUniform> = {
    ...waves,
    ...palette,
    ...light,
    uNoise: noise,
    uClock: { value: START },
    uFoam: { value: null },
    uDrift: { value: null },
    uSand: { value: sand.texture },
    uArea: sand.area,
    uSpan: sand.span,
    uMirror: { value: mirror.texture },
    uMirrorM: { value: new Matrix4() },
    uDepth: { value: post.scene.depthTexture },
    uRange: { value: new Vector2(NEAR, FAR) },
    uRes: { value: new Vector2() },
    uX: { value: 0 },
    uLit: { value: 0 },
  }
  uniforms.uCity = uniforms.uLit // the town's own shaders already declare uLit
  const mirrorCam = new PerspectiveCamera()
  mirrorCam.layers.set(MIRROR_LAYER)

  // warm the foam up so the first frame already has a history
  const T = waves.uTime
  for (let i = 360, back = 32; i > 0; i--) {
    const dt = i > 260 ? 0.19 : 1 / 20 // coarse at first: only the wet sand remembers that far back
    T.value = START - (back -= dt)
    fillWaves(waves.uWaves.value, T.value)
    swash.step(gl)
    foam.step(gl, dt)
  }
  T.value = START
  swash.step(gl)
  return { uniforms, swash, foam, sand, mirror, post, mirrorCam }
}

type Hero = { v: Vector4; released: boolean }

/** onFail: this device cannot keep up, or lost its graphics. The still picture is better. */
export function Scene({ onReady, onFail }: { onReady: () => void; onFail: () => void }) {
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)
  const setDpr = useThree((s) => s.setDpr)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const world = useMemo(() => makeWorld(gl), [gl])

  const parts = useMemo(() => {
    const u = world.uniforms
    const water = seaGeometry(LOW ? 260 : 420, LOW ? 40 : 72, LOW ? 3 : 7)
    const reflection = new Mesh(water, seaMaterial(u, 'mirror'))
    reflection.layers.set(MIRROR_LAYER)
    const late = world.post.painterly
    const spray = new Mesh(sprayGeometry(LOW ? 7000 : 48000, LOW ? 160 : 700), sprayMaterial(u, late))
    for (const m of [reflection, spray]) m.frustumCulled = false
    // the town, seen twice: once more upside down in the wet sand
    const stone = castleMaterial(u)
    const town = [new Mesh(castleGeometry(), stone), new Mesh(shoreGeometry(), stone), new Mesh(townGeometry(), townMaterial(u)), lamps(u)]
    for (const m of town) {
      m.frustumCulled = false
      m.layers.enable(MIRROR_LAYER)
    }
    return {
      reflection,
      spray,
      late,
      sea: [water, seaMaterial(u, 'near')] as const,
      far: [farSeaGeometry(), seaMaterial(u, 'far')] as const,
      beach: [beachGeometry(LOW ? 80 : 160), beachMaterial(u)] as const,
      sky: [skyGeometry(), skyMaterial(u)] as const,
      coast: [coastGeometry(LOW ? 160 : 320), coastMaterial(u)] as const,
      town,
    }
  }, [world])

  const state = useMemo(
    () => ({
      base: new PerspectiveCamera(),
      view: VIEWS.wide,
      px: 0, py: 0, sx: 0, sy: 0,
      clock: START,
      speed: 1,
      heroes: [] as Hero[],
      presses: control.presses,
      shake: 0,
      sunFor: -1,
      slow: 0,
      stuck: 0,
      dpr: 1,
      wide: 1, // how much further the lens is opened to keep a giant wave in the picture
      ready: false,
      laid: false,
      turn: [0, 0, 0], // aside, up, and how far the lens opens
      a: new Vector3(),
      b: new Vector3(),
      way: 0, // hours the light still has to go, and which way round
      hours: 0, // since the start of 1970, for the moon: a visitor can drag into another day
      pull: { x: 0, day: 0, rate: PULL },
      // the name
      dabs: [] as Dab[],
      nameX: 0,
      next: 0, // next dab to press; dabs.length means it is whole
      pace: 0,
      dry: 0,
      pen: null as null | { x: number; z: number; wide: number; deep: number; at: number },
      last: null as null | Dab,
    }),
    [],
  )

  /** Where a point of the picture falls on the sand or the water. */
  const ground = useMemo(
    () => (c: PerspectiveCamera, x: number, y: number) => {
      const d = state.a.set(x, y, 0.5).unproject(c).sub(c.position)
      if (d.y >= -1e-3) return null
      let h = 0
      let z = 0
      for (let i = 0; i < 4; i++) {
        z = c.position.z + d.z * ((h - c.position.y) / d.y)
        h = Math.max(z, 0) * 0.055 + 0.015
      }
      return [c.position.x + (d.x * (z - c.position.z)) / d.z, z] as [number, number]
    },
    [state],
  )

  useEffect(() => {
    const ratio = size.width / size.height
    const v = (state.view = inFrame(ratio))
    for (const c of [camera, state.base]) {
      c.fov = v.fov
      c.aspect = ratio
      c.near = NEAR
      c.far = FAR
      c.position.fromArray(v.pos)
      c.lookAt(...aim(v))
      c.updateProjectionMatrix()
      c.updateMatrixWorld()
    }
    state.sunFor = -1
    state.laid = true

    // ---- lay the name out on the sand, square to the lens and drawn out so it reads from low down
    const [nx, ny] = v.name.at
    const half = v.name.width * Math.min(1, 1.6 / ratio) // no larger on a wide window, or its last line leaves the picture
    const mid = ground(state.base, nx, ny)
    const l = ground(state.base, nx - half, ny)
    const r = ground(state.base, nx + half, ny)
    if (mid && l && r) {
      const wide = Math.hypot(r[0] - l[0], r[1] - l[1])
      const { strokes, height, top } = nameStrokes()
      const away = [mid[0] - v.pos[0], mid[1] - v.pos[2]]
      const far = Math.hypot(...away)
      const [fx, fz] = [away[0] / far, away[1] / far] // away from the lens: these lines stay upright in the picture
      const yaw = (v.yaw * Math.PI) / 180
      const [rx, rz] = [Math.cos(yaw), Math.sin(yaw)] // and these stay level
      const tall = Math.min((far / v.pos[1]) * 0.84, 3.4) // undoes most of the foreshortening
      const tilt = 0.03
      const put = ([a, b]: Touch): [number, number] => {
        const u = (a - 0.5) * wide
        const w = (b - top + height / 2 + (a - 0.5) * tilt) * wide * tall
        return [mid[0] + rx * u + fx * w, mid[1] + rz * u + fz * w]
      }
      const radius = wide * (v === VIEWS.tall ? 0.0088 : 0.0098)
      state.dabs = strokes.flatMap((s) =>
        s.slice(1).flatMap((p, i) => {
          const q = s[i]
          const d: Dab = [...put(q), ...put(p), radius * q[2], radius * p[2], q[3], p[3]]
          return [d, ...crumbs(d, i === s.length - 2, Math.random)]
        }),
      )
      state.nameX = mid[0]
      // drawings reach as wide and as near as the picture's bottom corners, with room for the lens to move, also when it
      // has turned as far as it goes
      const mean = ((v.yaw + v.turn[0] / 2) * Math.PI) / 180
      const [sin, cos] = [Math.sin(mean), Math.cos(mean)]
      const turned = state.base.clone()
      turned.fov = wider(v.fov, 1 + OPEN)
      turned.lookAt(...aim({ pos: v.pos, yaw: v.yaw + v.turn[0], pitch: v.pitch - v.turn[1] }))
      turned.updateProjectionMatrix()
      turned.updateMatrixWorld()
      const corners = [state.base, turned].flatMap((lens) =>
        [-1, 1].map((x) => {
          const [cx, cz] = ground(lens, x, -1)!
          const [ox, oz] = [cx - v.pos[0], cz - v.pos[2]]
          return [Math.abs(ox * cos + oz * sin), ox * sin - oz * cos]
        }),
      )
      const slope = Math.max(...corners.map(([side, ahead]) => side / ahead)) * 1.12
      world.sand.cover(v.pos[0], v.pos[2], mean, slope, Math.min(...corners.map((c) => c[1])) / 1.3)
      world.sand.clear(gl)
      world.sand.queue = [...state.dabs]
      state.next = state.dabs.length
    }
    invalidate()
  }, [size, camera, state, invalidate, world, gl, ground])

  // Pointer: pull the sky sideways to move the hour, press and hold the sea, or draw in the sand.
  useEffect(() => {
    const el = gl.domElement
    el.style.touchAction = 'pinch-zoom' // one finger plays, two zoom
    const at = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect()
      return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2] as const
    }
    const what = (x: number, y: number) => {
      const p = ground(camera, x, y)
      if (!p) return 'sky' as const
      return p[1] <= 1 ? ('sea' as const) : world.sand.reaches(...p) ? ('sand' as const) : ('' as const)
    }
    /** Hours per half width. Whoever takes hold of the sun or the moon itself keeps it under the hand. */
    const rate = (x: number, y: number) => {
      const screen = (d: Vector3) => state.a.copy(d).multiplyScalar(1000).add(camera.position).project(camera)
      const reach = Math.max(0.13, 60 / el.clientHeight)
      const hour = toClock(control.day)
      for (const [now, later] of [
        [light.uSol.value, () => placeSun(hour + 0.2, state.b)],
        [light.uLuna.value, () => placeMoon(state.hours + 0.2, state.b)],
      ] as const) {
        const { x: sx, y: sy, z } = screen(now)
        if (z > 1 || Math.hypot(((sx - x) * el.clientWidth) / el.clientHeight, sy - y) > reach) continue
        later()
        return Math.min(Math.max(0.2 / (screen(state.b).x - sx), 1), PULL - 0.01)
      }
      return PULL
    }
    const press = (x: number, y: number) => {
      const p = ground(camera, x, y)
      if (!p || p[1] < 1) return void (state.pen = null)
      const old = state.pen
      const gone = old ? Math.hypot(p[0] - old.x, p[1] - old.z) : 0
      if (old && gone < 0.008) return
      // a quick finger skims, a slow one digs in
      const now = performance.now()
      const speed = old ? gone / Math.max(now - old.at, 4) : 0
      const deep = old ? old.deep + (Math.max(0.55, 1 - speed * 0.12) - old.deep) * 0.3 : 0.8
      const far = Math.hypot(p[0] - camera.position.x, p[1] - camera.position.z)
      const wide = 0.024 * Math.min(Math.max(far / 6, 1), 2) * (0.75 + 0.35 * deep) * (0.92 + 0.16 * Math.random())
      const from = old ?? { x: p[0], z: p[1], wide, deep }
      state.last = [from.x, from.z, p[0], p[1], from.wide, wide, from.deep, deep]
      world.sand.queue.push(state.last, ...crumbs(state.last, false, Math.random))
      state.pen = { x: p[0], z: p[1], wide, deep, at: now }
      if (STILL) invalidate()
    }
    const down = (e: PointerEvent) => {
      if (e.button || !e.isPrimary) return
      const [x, y] = at(e)
      const w = what(x, y)
      if (!w) return
      el.setPointerCapture(e.pointerId)
      if (w === 'sky') {
        state.pull = { x, day: control.target, rate: rate(x, y) }
        setDragging(true)
      }
      else if (w === 'sand') {
        setDrawing(true)
        state.pen = null
        press(x, y)
      } else hold(true, ground(camera, x, y)![0])
    }
    const move = (e: PointerEvent) => {
      if (!e.isPrimary) return
      const [x, y] = at(e)
      state.px = x
      state.py = y
      if (control.dragging) setDay(state.pull.day + (x - state.pull.x) * state.pull.rate)
      else if (control.drawing) {
        const all = e.getCoalescedEvents?.() ?? [] // can come back empty
        for (const c of all.length ? all : [e]) press(...at(c))
      } else if (!control.holding) setHover(what(x, y))
    }
    const up = () => {
      if (control.drawing && state.last) world.sand.queue.push(...crumbs(state.last, true, Math.random))
      state.last = null
      setDragging(false)
      setDrawing(false)
      hold(false)
    }
    const touch = (e: TouchEvent) => {
      if (e.touches.length > 1) up()
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('touchstart', touch, { passive: true })
    const un = subscribe(() => STILL && invalidate())
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('touchstart', touch)
      un()
    }
  }, [gl, camera, state, invalidate, ground, world])

  useEffect(() => {
    gl.domElement.addEventListener('webglcontextlost', onFail)
    return () => gl.domElement.removeEventListener('webglcontextlost', onFail)
  }, [gl, onFail])

  useEffect(
    () => () => {
      for (const o of [world.foam, world.swash, world.sand, world.post, world.mirror]) o.dispose()
    },
    [world],
  )

  useFrame((_, delta) => {
    if (!state.laid) return
    const { uniforms: u, foam, swash, sand, post } = world
    if (state.ready && !STILL) {
      // Before anything is drawn, because a new size empties the canvas.
      // shortcut: only ever lowers resolution, add a way back up if scenes get heavier and lighter
      state.stuck = delta > 0.5 ? state.stuck + 1 : 0 // one long gap is only a tab coming back
      if (state.stuck > 3) return onFail()
      const least = state.dpr <= 0.6
      state.slow = delta > (least ? 1 / 20 : 1 / 40) && delta < 1 ? state.slow + (delta > 0.2 ? 6 : 1) : Math.max(0, state.slow - 1)
      if (state.slow > 45) {
        state.slow = 0
        if (least) return onFail()
        state.dpr *= 0.85
        setDpr(state.dpr)
      }
    }
    const dt = Math.min(delta, 0.05)
    const s = state
    const T = u.uTime
    const far = (h: Hero) => crestAt(h.v.x, h.v.y, T.value)

    // ---- the waves the visitor raises. Each keeps its own crest until it has run up the sand.
    s.heroes = s.heroes.filter((h) => T.value < h.v.x * PERIOD + KX * h.v.y + SWASH)
    let held = s.heroes.find((h) => !h.released)
    const running = s.heroes.some((h) => h.released && far(h) > 4)
    // A quick tap can start and finish between two animation frames.
    const tapped = s.presses !== control.presses
    s.presses = control.presses
    if ((control.holding || tapped) && !held) {
      const { peak, spread } = s.view
      const x = Math.min(Math.max(control.holdX, peak - 2), peak + 10) // always where the picture shows it whole
      // far enough out that a wave already on its way can finish breaking first
      const n = Math.ceil((T.value + travel(running ? 60 : 34) - KX * x) / PERIOD)
      held = s.heroes.find((h) => h.v.x === n)
      if (held) held.released = false
      else {
        const all = u.uHero.value as Vector4[]
        const v = all.find((a) => !s.heroes.some((h) => h.v === a)) ?? s.heroes.shift()!.v
        v.set(n, x, 0, spread)
        s.heroes.push((held = { v, released: false }))
      }
    }
    let want = 1
    if (held) {
      held.v.z = Math.min(1, held.v.z + dt * (1.04 - 0.91 * held.v.z))
      want = far(held) > 30 ? 1.6 : 0.1 // time almost stops while it grows
      if (!control.holding) {
        held.released = true
        held.v.z = Math.max(held.v.z, 0.38) // a tap still sends something
      }
    } else if (s.heroes.some((h) => far(h) > 24)) want = 1.5
    if (s.heroes.some((h) => h.released && far(h) < 24 && far(h) > 2)) want = 0.75 // never cut a crash short
    let draw = 0
    for (const h of s.heroes) {
      const d = far(h)
      const base = wave(h.v.x)[0]
      const hit = landing(base + boost(base) * h.v.z, h.v.y)
      if (h.released && d < hit && d > hit - 0.85) s.shake = Math.max(s.shake, h.v.z)
      draw = Math.max(draw, Math.min(1, h.v.z * 2.1) * smooth(hit, hit + 14, d))
    }
    u.uDraw.value = STILL ? 0 : draw * 1.28

    if (STILL) {
      // no motion: show the instant the wave breaks instead of the way there
      for (const h of s.heroes) {
        if (!h.released) h.v.z = 1
        else {
          const goal = h.v.x * PERIOD + KX * h.v.y - travel(10)
          while (T.value < goal) {
            T.value += 1 / 20
            fillWaves(u.uWaves.value as Float32Array, T.value)
            swash.step(gl)
            foam.step(gl, 1 / 20)
          }
          // the sea has been over the sand meanwhile: only the name comes back
          sand.clear(gl)
          sand.queue = [...s.dabs]
        }
      }
      s.heroes = s.heroes.filter((h) => !h.released)
      control.day = control.target
    } else {
      s.speed += (want - s.speed) * (1 - Math.exp(-dt * 5))
      const step = dt * s.speed
      T.value += step
      fillWaves(u.uWaves.value as Float32Array, T.value)
      s.clock += dt
      swash.step(gl)
      foam.step(gl, step)
      // the short way round, across midnight too, unless a hand is already pulling it the other way
      const short = ((control.target - control.day + 36) % 24) - 12
      const way = short + 24 * Math.round((s.way - short) / 24)
      const go = way * (1 - Math.exp(-dt * (control.dragging ? 14 : 3)))
      s.way = way - go
      control.day = (((control.day + go) % 24) + 24) % 24

      // ---- the name: wiped by the big waves, traced again once the sand has drained
      let covered = false
      const since = T.value - KX * s.nameX
      for (let n = Math.floor(since / PERIOD); n * PERIOD > since - SWASH; n--) {
        const a = (since - n * PERIOD) / SWASH
        const raised = s.heroes.some((h) => h.v.x === n && runUp(h.v, s.nameX) > 3)
        if ((wave(n)[1] > 4 || raised) && a > 0.09 && a < 0.74) covered = true
      }
      if (covered) {
        s.next = 0
        s.dry = 0
      } else if (s.next < s.dabs.length && (s.dry += step) > 1.8) {
        s.pace += dt * (s.dabs.length / 7)
        const k = Math.min(Math.floor(s.pace), s.dabs.length - s.next)
        s.pace -= Math.floor(s.pace)
        sand.queue.push(...s.dabs.slice(s.next, s.next + k))
        s.next += k
      }
      sand.step(gl, step)
    }
    control.time = T.value
    control.raised = s.heroes.map((h) => h.v)
    if (STILL) sand.step(gl, 0)
    ;[u.uFoam.value, u.uDrift.value] = foam.textures
    u.uSand.value = sand.texture
    u.uClock.value = s.clock

    // ---- light, from where the sun and the moon really are
    const day = control.day
    const e = fromNoon(day)
    if (Math.abs(day - s.sunFor) > 1e-5) {
      s.sunFor = day
      setPalette(day)
      palette.c_sun.value.multiplyScalar(1 + 0.3 * smooth(30, 31, e) * (1 - smooth(33, 34.5, e))) // straight onto everything we see
      const hour = toClock(day)
      const now = today() * 24 + clockHour()
      const turn = (from: number) => from + ((((hour - from + 12) % 24) + 24) % 24) - 12
      s.hours = turn(s.hours)
      if (!control.held && Math.abs(s.hours - now) > 12) s.hours = turn(now)
      const { uSol, uLuna, uDisc, uSun, uBeam, uMoon, uNight, uDay, uKey, uKeyBeam } = light
      const direct = placeSun(hour, uSol.value)
      const [up, face] = placeMoon(s.hours, uLuna.value)
      const moonlight = up * face * uNight.value
      uMoon.value = up * mixUp(0.3, 1, smooth(17.6, 19, e) * (1 - smooth(29, 30.4, e)))
      uDisc.value.copy(direct > 0 ? uSol.value : uLuna.value)
      uBeam.value = direct > 0 ? direct : moonlight
      const high = smooth(-0.07, 0.01, uSol.value.y)
      uKey.value.copy(high ? uSol.value : uLuna.value)
      uKeyBeam.value = high || moonlight
      // What shapes things: the sun, a little higher than it is; once it is hidden, the bright sky it left behind; at
      // night the sky over the sea, and the moon as far as there is one.
      const lift = (d: Vector3, y: number) => d.setY(Math.max(d.y, 0) + y).normalize()
      lift(uSun.value.copy(uSol.value), mixUp(0.34, 0.16, uDay.value))
      uSun.value.lerp(lift(s.b.copy(uSol.value).setY(0).normalize(), 0.55), 1 - direct)
      uSun.value.lerp(s.b.set(0.45, 0.7, -0.55), uNight.value).normalize()
      uSun.value.lerp(lift(s.b.copy(uLuna.value), 0.2), Math.min(moonlight * 1.6, 1)).normalize()
    }

    // ---- the town's lights follow the dusk, slowly: they come on one by one for whoever stays
    u.uLit.value += (smooth(17.85, 19.1, e) * (1 - smooth(28.9, 30.1, e)) - u.uLit.value) * (STILL || !s.ready ? 1 : 1 - Math.exp(-dt / 5))

    // ---- camera: a slow breath, plus the pointer
    const v = s.view
    const k = 1 - Math.exp(-dt * 2.2)
    const lean = STILL || v === VIEWS.tall ? 0 : 1 // a phone has no room to spare beside the name
    s.sx += (s.px * lean - s.sx) * k
    s.sy += (Math.min(s.py, 0) * lean - s.sy) * k // never up, or the last line of the name would leave the picture
    s.shake *= Math.exp(-dt * 1.7)
    const c = STILL ? 0 : s.clock - START
    const j = s.shake * 0.035
    camera.position.set(
      v.pos[0] + Math.sin(c * 0.055) * 0.18 + s.sx * 0.35 + Math.sin(c * 31) * j,
      v.pos[1] + Math.sin(c * 0.083) * 0.1 + s.sy * 0.16 + Math.sin(c * 37 + 1) * j,
      v.pos[2] - (1 - Math.cos(c * 0.047)) * 0.25,
    )
    {
      const d = light.uDisc.value
      const deg = 180 / Math.PI
      const tan = Math.tan(v.fov / 2 / deg)
      const side = Math.atan2(d.x, -d.z) * deg - v.yaw
      const edge = Math.atan(0.62 * tan * camera.aspect) * deg
      const yaw = Math.max(side - edge, 0) // only to the right: on the left they are never this low
      const up = Math.max(Math.asin(d.y) * deg + v.pitch - Math.atan(0.72 * tan) * deg, 0)
      const [Y, P] = v.turn
      const near = Math.min(light.uBeam.value * 3, 1) * (1 - smooth(Y + 1, Y + 11, yaw)) * smooth(-edge - 5, -edge + 5, side) * (1 - smooth(P + 3, P + 12, up))
      const to = [Math.min(yaw, Y) * near, Math.min(up, P) * near, OPEN * near * smooth(0, 4, Math.max(up, yaw))]
      const still = control.dragging && s.pull.rate < PULL // the sun or the moon is in someone's hand
      const k = STILL || !s.ready ? 1 : still ? 0 : 1 - Math.exp(-dt * 1.1)
      s.turn = s.turn.map((t, i) => t + (to[i] - t) * k)
    }
    const look = aim({ pos: v.pos, yaw: v.yaw + s.turn[0], pitch: v.pitch - s.turn[1] })
    camera.lookAt(look[0] + s.sx * 0.5, look[1] + s.sy * 0.3 + Math.cos(c * 29) * j * 4, look[2])
    camera.updateMatrixWorld()

    // ---- the lens opens when a giant comes, so its crest never leaves the picture
    let top = 0
    for (const h of s.heroes) {
      const D = far(h)
      if (D < 0 || D > 60) continue
      const base = wave(h.v.x)[0]
      const down = 1 - 0.78 * smooth(5.5, -1, D) // it has broken and is sinking
      for (let x = h.v.y - 12; x <= h.v.y + 18; x += 3) {
        const k = h.v.z * Math.exp(-(((x - h.v.y) / h.v.w) ** 2))
        const p = s.a.set(x, (base + k * boost(base)) * 1.22 * down, -crestAt(h.v.x, x, T.value)).project(s.base)
        if (p.z < 1 && Math.abs(p.x) < 1.1) top = Math.max(top, p.y)
      }
    }
    s.wide += (Math.min(Math.max(1, top / 0.88), 1.4) - s.wide) * (STILL ? 1 : 1 - Math.exp(-dt * 2.4))
    camera.fov = wider(v.fov, s.wide * (1 + s.turn[2]))
    camera.updateProjectionMatrix()

    // ---- sizes
    const pr = gl.getPixelRatio()
    const W = Math.round(size.width * pr)
    const H = Math.round(size.height * pr)
    const res = u.uRes.value as Vector2
    if (res.x !== W || res.y !== H) {
      res.set(W, H)
      post.resize(W, H)
      world.mirror.setSize(W >> (LOW ? 2 : 1), H >> (LOW ? 2 : 1))
    }

    // ---- the wave mirrored in calm water and wet sand
    const m = world.mirrorCam
    m.fov = camera.fov
    m.aspect = camera.aspect
    m.near = NEAR
    m.far = FAR
    m.updateProjectionMatrix()
    m.position.set(camera.position.x, 2 * MIRROR_Y - camera.position.y, camera.position.z)
    camera.getWorldDirection(s.a)
    m.up.set(0, -1, 0)
    m.lookAt(s.b.copy(m.position).add(s.a.setY(-s.a.y)))
    m.updateMatrixWorld()
    ;(u.uMirrorM.value as Matrix4).multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse)
    gl.setClearColor(0, 0)
    gl.setRenderTarget(world.mirror)
    gl.clear()
    gl.render(scene, m)

    gl.setRenderTarget(post.scene)
    gl.clear()
    gl.render(scene, camera)
    const seen = (d: Vector3) => s.a.copy(d).multiplyScalar(1000).add(camera.position).project(camera)
    const px = (d: Vector3) => (seen(d).z > 1 ? [-1, -1] : [(s.a.x * 0.5 + 0.5) * size.width, (0.5 - s.a.y * 0.5) * size.height])
    control.sunAt = px(light.uSol.value)
    control.moonAt = px(light.uLuna.value)
    const ahead = seen(light.uDisc.value).z < 1 ? 1 : 0
    post.sun.value.set(s.a.x * 0.5 + 0.5, s.a.y * 0.5 + 0.5)
    post.sunOn.value = mixUp(0.55, 1, light.uDay.value) * light.uBeam.value * ahead
    // the glow behind the town draws a bright line along roofs, palms and castle
    const low = s.b.copy(light.uSol.value).setY(0.06)
    post.rim.value = seen(low).z < 1 ? smooth(14.6, 16.6, e) * (1 - smooth(18.2, 19.4, e)) : 0
    post.rimAt.value = s.a.x * 0.5 + 0.5
    const image = post.paintOver(gl)
    if (parts.late) {
      gl.autoClear = false
      gl.setRenderTarget(image)
      gl.render(parts.spray, camera) // on top of the paint, so drops stay fine
      gl.autoClear = true
    }
    post.finish(gl, image)

    if (!s.ready) {
      s.ready = true
      s.dpr = pr
      onReady()
    }
  }, 1)

  return (
    <>
      <mesh geometry={parts.sky[0]} material={parts.sky[1]} frustumCulled={false} renderOrder={-2} />
      <mesh geometry={parts.coast[0]} material={parts.coast[1]} frustumCulled={false} />
      {parts.town.map((m) => <primitive key={m.id} object={m} />)}
      <mesh geometry={parts.far[0]} material={parts.far[1]} frustumCulled={false} />
      <mesh geometry={parts.beach[0]} material={parts.beach[1]} frustumCulled={false} />
      <mesh geometry={parts.sea[0]} material={parts.sea[1]} frustumCulled={false} renderOrder={1} />
      <primitive object={parts.reflection} />
      {!parts.late && <primitive object={parts.spray} renderOrder={2} />}
    </>
  )
}

const mixUp = (a: number, b: number, t: number) => a + (b - a) * t
