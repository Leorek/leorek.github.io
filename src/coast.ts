// What closes the view: Fuengirola from the beach of Santa Amalia, looking down the shore. From left to right the
// river mouth with its footbridge, the Sohail Castle, and the town in front of the mountains (see town.ts).
// Drawn here from scratch; maps and photographs were only looked at. The order is the real one, but the shore
// swings about 25 degrees further out to sea than it does there, or the town would not fit in the picture.
import { BufferAttribute, BufferGeometry, Matrix4, DoubleSide, ShaderMaterial, Vector3, type IUniform } from 'three'
import { commonGLSL } from './glsl'
import { smooth } from './palette'

export const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453
  return s - Math.floor(s)
}
const noise = (x: number, y: number) => {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const u = x - i
  const v = y - j
  const s = (a: number) => a * a * (3 - 2 * a)
  const h = (a: number, b: number) => hash(a + b * 57.31)
  const p = h(i, j) + (h(i + 1, j) - h(i, j)) * s(u)
  const q = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * s(u)
  return p + (q - p) * s(v)
}
const ridge = (x: number, y: number) => {
  let a = 0
  let w = 0.5
  for (let o = 0; o < 5; o++) {
    a += w * (1 - Math.abs(noise(x, y) * 2 - 1)) ** 1.6
    x = x * 2.03 + 7.1
    y = y * 2.03 + 3.7
    w *= 0.5
  }
  return a
}

const RAD = Math.PI / 180
export const at = (yaw: number, d: number) => [d * Math.sin(yaw * RAD), 4 - d * Math.cos(yaw * RAD)] as const
export const CASTLE = { yaw: 73, d: 720 }
export const RIVER = [506, 574]

/** The shore is straight here and swings out towards the castle, with a dent where the river comes out. How far out, x metres along. */
export const bay = (x: number) =>
  270 * smooth(140, 600, x) - 56 * smooth(400, 492, x) * smooth(592, 566, x) + 40 * smooth(600, 660, x) - 200 * smooth(720, 900, x)
/** The mountains behind the town, by compass: how many degrees above the horizon, at each yaw. */
const RIDGE = [
  [70, 0],
  [73, 1.15],
  [76, 2.96],
  [78.5, 4.35],
  [80.4, 5.25],
  [81.6, 5.17],
  [83.2, 5.87],
  [84.6, 6.57],
  [86.4, 6.94],
  [87.6, 7.2],
  [88.8, 6.99],
  [90.1, 6.62],
  [91.3, 6.76],
  [92.8, 6.93],
  [95.3, 6.56],
  [98, 6.1],
  [101, 6.5],
  [105, 6.71],
  [112, 5],
]
const crest = (yaw: number) => {
  if (yaw >= 112) return RIDGE[RIDGE.length - 1][1]
  const i = Math.max(
    RIDGE.findIndex((r) => r[0] > yaw),
    1,
  )
  const [[a, p], [b, q]] = [RIDGE[i - 1], RIDGE[i]]
  // Match the slope on both sides of each shoulder.
  const [prev, lo] = RIDGE[Math.max(0, i - 2)]
  const [next, hi] = RIDGE[Math.min(i + 1, RIDGE.length - 1)]
  const t = Math.max(0, (yaw - a) / (b - a))
  const left = ((q - lo) * (b - a)) / (b - prev)
  const right = ((hi - p) * (b - a)) / (next - a)
  return p + (q - p) * t * t * (3 - 2 * t) + t * (1 - t) * (left * (1 - t) - right * t)
}

/** The low shore and the mountains, as real relief so light rakes over them. */
export function coastGeometry(cols: number) {
  const pos: number[] = []
  const layer: number[] = []
  const idx: number[] = []
  const grid = (l: number, rows: number, at: (u: number, v: number) => [number, number, number]) => {
    const base = pos.length / 3
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        pos.push(...at(i / cols, j / rows))
        layer.push(l || -260 * (j / rows) ** 1.7)
        if (i < cols && j < rows) {
          const a = base + j * (cols + 1) + i
          idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1)
        }
      }
  }
  // the beach running on, open where the river comes out
  grid(0, 14, (u, v) => {
    const x = 120 + 880 * u ** 1.1
    const inland = 260 * v ** 1.7
    const river = smooth(RIVER[0] - 8, RIVER[0], x) * smooth(RIVER[1] + 8, RIVER[1], x)
    const y = 2.6 * smooth(0, 24, inland) + 0.5 * smooth(60, 70, inland) - 0.9 * (1 - smooth(0, 4, inland))
    return [x, y - 5 * (1 - smooth(150, 235, x)) - 5 * river, -bay(x) + inland + 3 * noise(x * 0.03, 3)]
  })
  // Broad, slanting watersheds. Cut the drainage into the depth of
  // the slope and keep only a little broken limestone on the skyline.
  grid(1, 38, (u, v) => {
    const a = u < 0.75 ? 69 + 34 * u : 94.5 + 70 * (u - 0.75)
    const fall = 1 - v
    const spine = a + fall * (4.4 + 2.2 * Math.sin(a * 0.36)) + 0.34 * noise(a * 0.67, v * 5)
    const basin = noise(spine * 0.29, v * 1.9)
    const gullies = ridge(spine * 0.46, v * 2.7)
    const d = 3990 + 4080 * v - (370 + 310 * fall) * (basin + 0.32 * gullies)
    const [x, z] = at(a, d)
    const skyline = crest(a) + 0.16 * (noise(a * 1.7, 4) - 0.5) + 0.056 * (noise(a * 5, 8) - 0.5)
    return [x, Math.tan(skyline * RAD) * d * v - 21 * fall, z]
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('aLayer', new BufferAttribute(new Float32Array(layer), 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// The wave shader raises the key to keep the water readable. Use the actual
// solar altitude for architecture wherever the clock supplies it.
export const coastUniforms = (u: Record<string, IUniform>) => ({ ...u, uCoastSun: u.uSol ?? u.uSun })

const solar = /* glsl */ `
  uniform vec3 uCoastSun;
  float sunshine(){ return smoothstep(-.012,.12,uCoastSun.y); }
`

export const coastMaterial = (uniforms: Record<string, IUniform>) =>
  new ShaderMaterial({
    uniforms: { ...coastUniforms(uniforms), uRidgeNight: uniforms.uNight ?? { value: 0 } },
    side: DoubleSide,
    vertexShader: `attribute float aLayer; varying vec3 vN, vP; varying float vL; void main(){ vN = normal; vP = position; vL = aLayer; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `
    ${commonGLSL}
    ${solar}
    uniform float uRidgeNight;
    varying vec3 vN, vP; varying float vL;
    void main(){ vec3 V = normalize(cameraPosition-vP), n = normalize(vN); if(n.y<0.) n=-n;
      vec3 air = skyGrad(normalize(vec3(-V.x, .035, -V.z)));
      float d = length(vP.xz);
      if(vL < .5){
        float grain = brush(vP.xz*vec2(.017,.046)).g;
        vec3 c = mix(c_sandDark, c_sand, .50+.30*grain);
        c = mix(c, c_sandDark*(c_amb+c_sun)*(.34+.23*grain), smoothstep(572.,578.,vP.x)*.8);
        // Shade at the foot of the promenade and under the reed canopies.
        float inland = -vL;
        float wall = smoothstep(40.,49.,inland)*(1.-smoothstep(49.,57.,inland));
        vec2 mat = vec2(mod(vP.x-258.,8.5)-4.25,inland-37.);
        float shade = (1.-smoothstep(.2,1.3,length(mat/vec2(3.1,6.8))))*step(260.,vP.x)*step(vP.x,336.);
        c *= .98-.21*wall-.27*shade+.29*(grain-.5);
        gl_FragColor = vec4(mix(c,air,.06+.22*smoothstep(100.,1000.,d)),1.);
      } else {
        vec2 uv = vec2(vP.z-.72*vP.y,vP.y);
        float scrub = brush(uv*vec2(.0046,.0062)).g;
        float rock = brush(uv*vec2(.0016,.0023)+.04*scrub).g;
        float bare = smoothstep(410.,930.,vP.y+360.*(rock-.5)+210.*(scrub-.5));
        vec3 pine = mix(c_land,c_sand*c_shallow.rgr,.29)*(.44+.42*scrub);
        vec3 limestone = mix(c_cloudShade,c_sand,.56)*(.54+.51*rock+.06*scrub);
        float rake = smoothstep(-.26,.39,dot(n,uCoastSun)-.48*uCoastSun.y);
        vec3 slope = mix(pine,limestone,bare)*(.46+.59*rake);

        // A low sun behind the ridge lights the air beyond it. Keep
        // the nearer haze cool so the face falls into shadow at dusk.
        float behind = smoothstep(.44,.95,dot(-V,uCoastSun));
        float day = sunshine()*(1.-behind*(1.-smoothstep(.07,.49,uCoastSun.y)));
        float low = 1.-smoothstep(280.,1060.,vP.y);
        vec3 hazeColour = mix(c_cloudShade,c_skyMid,.22);
        vec3 shade = mix(c_land*.62,hazeColour,.08+.26*low);
        shade *= .90+.13*rock+.16*rake;
        vec3 c = mix(shade,mix(slope,air,.22+.30*low),day);
        c = mix(c,mix(c_land*.76,skyGrad(-V),.71),uRidgeNight);
        gl_FragColor = vec4(c,.45);
      } }`,
  })

export const P = (x: number, y: number, z: number) => new Vector3(x, y, z)

// Pigments are mixed from the live palette in the shader. The other two
// values are baked occlusion and how much of the evening uplight reaches here.
export const enum Paint {
  Lime,
  Stone,
  Earth,
  Needle,
  Bark,
  Straw,
  Flag,
  Metal,
}
export type Finish = [Paint, number, number]
export const lime: Finish = [Paint.Lime, 1, 0.28]
const stone: Finish = [Paint.Stone, 1, 1]
const bark: Finish = [Paint.Bark, 0.55, 0]

/** Index the faces directly. Even the whole pine grove is one draw, and
 * there are no temporary three.js meshes to build and merge at startup. */
export function kit() {
  const pos: number[] = [],
    paint: number[] = [],
    idx: number[] = []
  function point(p: Vector3, f: Finish, drop = 10) {
    pos.push(p.x, p.y, p.z)
    paint.push(...f, drop)
    return pos.length / 3 - 1
  }
  function face(f: Finish, a: Vector3, b: Vector3, c: Vector3, d?: Vector3, height?: number) {
    const top = height === undefined ? 10 : 0
    const i = point(a, f, height)
    idx.push(i, point(b, f, height), point(c, f, top))
    if (d) idx.push(i, i + 2, point(d, f, top))
  }
  // Square-ended tapered beams, also used for trunks and branches.
  function beam(a: Vector3, b: Vector3, r: number, f: Finish, tip = r) {
    const axis = b.clone().sub(a).normalize()
    const u = P(0, 0, 1)
    if (Math.abs(axis.z) > 0.95) u.set(1, 0, 0)
    u.cross(axis).normalize()
    const v = axis.clone().cross(u)
    const ring = (p: Vector3, w: number) =>
      [0, 1, 2, 3].map((i) =>
        p
          .clone()
          .addScaledVector(u, i < 2 ? w : -w)
          .addScaledVector(v, i === 1 || i === 2 ? w : -w),
      )
    const lo = ring(a, r),
      hi = ring(b, tip)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      face(f, lo[i], lo[j], hi[j], hi[i])
    }
    face(f, hi[0], hi[1], hi[2], hi[3])
  }
  // Origin at the foot. A positive angle turns the local x axis towards +z.
  function box(p: Vector3, w: number, h: number, d: number, f: Finish, angle = 0, batter = 0) {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const corners = (y: number, pad: number) =>
      [0, 1, 2, 3].map((i) => {
        const x = (w / 2 + pad) * (i < 2 ? 1 : -1)
        const z = (d / 2 + pad) * (i === 1 || i === 2 ? 1 : -1)
        return P(p.x + c * x - s * z, p.y + y, p.z + s * x + c * z)
      })
    const lo = corners(0, batter),
      hi = corners(h, 0)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      face(f, lo[j], lo[i], hi[i], hi[j], h)
    }
    face(f, hi[3], hi[2], hi[1], hi[0])
    face(f, lo[0], lo[1], lo[2], lo[3])
  }
  function done() {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('aPaint', new BufferAttribute(new Float32Array(paint), 4))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }
  function darken(i: number, gain: number) {
    paint[i * 4 + 1] *= gain
  }
  return { point, idx, face, box, beam, darken, count: () => pos.length / 3, done }
}

/** Sohail from the river. Local +x points inland and +z faces the beach.
 * Follow the broken octagonal wall from the seaward bastion to the gate. */
export function castleGeometry() {
  const { point, idx, face, box, beam, darken, count, done } = kit()
  const battlements = (p: Vector3, length: number, turn: number, count: number, h: number) => {
    const step = length / count
    for (let i = 0; i < count; i++) {
      const k = (i + 0.5) * step - length / 2
      const wear = hash(p.x + i)
      const foot = p.clone().add(P(Math.cos(turn) * k, -0.08, Math.sin(turn) * k))
      box(foot, step * (0.49 + 0.13 * wear), h * (0.58 + 0.56 * wear), 0.88, [Paint.Stone, 0.82 + 0.27 * wear, 0.95], turn, 0.08)
    }
  }
  const wall = (x: number, z: number, X: number, Z: number, h: number, gain = 1) => {
    const p = P((x + X) / 2, 19, (z + Z) / 2)
    const a = Math.atan2(Z - z, X - x),
      w = Math.hypot(X - x, Z - z)
    const f: Finish = [Paint.Stone, gain, 0.92]
    box(p, w + 1, h - 19, 3.2, f, a, 0.8)
    box(p.clone().setY(h - 1.6), w + 0.9, 0.32, 3.62, [Paint.Stone, gain * 0.8, 0.75], a)
    battlements(p.setY(h).add(P(-Math.sin(a), 0, Math.cos(a))), w, a, Math.round(w / 2.5), 1.24)
  }
  const tower = (x: number, z: number, w: number, y: number, a: number, n: number) => {
    box(P(x, 18, z), w, y - 18, w, stone, a, 1.15)
    box(P(x, y - 1.7, z), w + 0.32, 0.36, w + 0.32, [Paint.Stone, 0.86, 0.8], a)
    for (let i = 0; i < 4; i++) {
      const t = a + (i * Math.PI) / 2
      const front = (h: number, depth: number) => P(x - Math.sin(t) * depth, h, z + Math.cos(t) * depth)
      battlements(front(y, w / 2 - 0.42), w, t, n, 1.68)
      if (Math.cos(t) > -0.05 && y > 45) {
        const height = y - 6
        box(front(height, w / 2 + 0.2), 1.06, 2.95, 0.28, [Paint.Stone, 0.68, 0.44], t)
        box(front(height + 0.12, w / 2 + 0.37), 0.61, 2.55, 0.18, bark, t)
      }
    }
  }
  wall(-48, -22, -48, 5, 39)
  wall(-48, 5, -34, 17, 40.1, 0.93)
  wall(-34, 17, -10, 21, 41.5)
  wall(-10, 21, 17, 17, 40.2, 0.94)
  wall(18, 14, 43, -4, 38.8)
  wall(43, -4, 46, -26, 37.6)
  tower(-47, 5, 8.6, 41.9, 0.45, 4)
  tower(-33, 17, 6, 40.4, 0.37, 3)
  tower(19, 13, 12.2, 54, -0.41, 5)
  tower(42, -2, 9.6, 46.5, -0.43, 4)

  // Recessed arch set into the thick projecting gatehouse, with a stone reveal.
  const gate = (x: number, y: number, d: number) => P(-10 + x, y, 24 + d)
  box(gate(0, 23, -2), 9, 18.6, 5.2, stone, 0, 0.42)
  const jamb: Finish = [Paint.Stone, 0.69, 0.78]
  for (const s of [-1, 1]) box(gate(s * 2.35, 29, 1), 0.85, 5, 0.9, jamb)
  face(bark, gate(-1.95, 29, 1), gate(1.95, 29, 1), gate(1.95, 34, 1), gate(-1.95, 34, 1))
  const arc = (i: number, r: number, d: number) => gate(r * Math.cos((i * Math.PI) / 12), 34 + r * Math.sin((i * Math.PI) / 12), d)
  for (let i = 0; i < 12; i++) {
    face(bark, gate(0, 34, 1), arc(i, 1.97, 1), arc(i + 1, 1.97, 1))
    face([Paint.Stone, 0.65 + 0.26 * hash(i), 0.78], arc(i, 1.93, 1.44), arc(i, 2.77, 1.44), arc(i + 1, 2.77, 1.44), arc(i + 1, 1.93, 1.44))
  }

  // Deep putlog holes in the render and a heavy threshold in front of the arch.
  for (let i = 0; i < 8; i++) {
    const u = -28 + i * 2.25
    box(P(u, 35.6 + 0.21 * hash(i), 19.6 + (u + 34) / 6), 0.42, 0.51, 0.28, [Paint.Stone, 0.48, 0.32], 0.16)
  }
  for (let i = 0; i < 4; i++) box(gate(0, 29.52 - i * 0.18, 1.3 + i * 0.55), 5.4, 0.28, 0.69, [Paint.Stone, 0.83, 0])
  beam(P(19, 54, 13), P(19, 65, 13), 0.17, bark)
  const flag = (i: number, y: number) => P(19 + i * 1.35, 64.8 - y + 0.33 * Math.sin(i * 1.6) - i * 0.12, 13 + 0.48 * Math.sin(i * 1.7))
  for (let i = 0; i < 4; i++) {
    for (const [low, high, paint] of [
      [0, 0.68, Paint.Flag],
      [0.68, 2, Paint.Straw],
      [2, 2.68, Paint.Flag],
    ]) {
      face([paint, 1.15, 0], flag(i, high), flag(i + 1, high), flag(i + 1, low), flag(i, low))
    }
  }

  const radius = (x: number, z: number) => Math.hypot(x / (x < 0 ? 1.18 : 1.36), z)
  function height(x: number, z: number) {
    const r = radius(x, z) * (0.89 + 0.21 * noise(x * 0.036, z * 0.034))
    const rock = ridge(x * 0.059 + 2, z * 0.04) - 0.44
    return 0.57 + 28.5 * (1 - smooth(24, 87, r)) + 9.4 * rock * smooth(22, 44, r) * smooth(86, 65, r)
  }
  // Sample the same slope for the path, the planting and its contact shade.
  const first = count()
  const N = 86
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = (i / N - 0.5) * 262,
        z = 94 - (j / N) * 145
      const gain = 0.56 + 0.92 * noise(x * 0.095, z * 0.089) - 0.43 * smooth(40, 23, radius(x, z))
      const a = point(P(x, height(x, z), z), [Paint.Earth, gain, 0])
      if (i < N && j < N) idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1)
    }
  }
  // Bake contact into the slope vertices under each tree. The map is
  // local to the hill, so it remains aligned from the reflected camera.
  function root(x: number, z: number, r: number) {
    const u = (x / 262 + 0.5) * N
    const v = ((94 - z) / 145) * N
    for (let j = Math.max(0, Math.floor(v - 4)); j <= Math.min(N, v + 4); j++) {
      for (let i = Math.max(0, Math.floor(u - 3)); i <= Math.min(N, u + 3); i++) {
        const d = Math.hypot((u - i) * 262, (v - j) * 145) / N
        if (d < r) darken(first + j * (N + 1) + i, 0.61 + 0.39 * smooth(0, r, d))
      }
    }
  }
  const trail = (t: number, edge: number) => {
    const x = -10 + 35 * Math.sin(6.6 * t) - t * 24
    const z = 24 + 49 * t + edge * 1.16
    return P(x, height(x, z) + 0.42, z)
  }
  for (let i = 0; i < 64; i++) {
    const a = i / 64,
      b = (i + 1) / 64
    face([Paint.Stone, 0.64, 0], trail(a, -1), trail(a, 1), trail(b, 1), trail(b, -1))
  }

  // Stone pines: crooked forks supporting a flat underside, broken into
  // separate sunlit pads above. The low scrub uses just one pad per tuft.
  function pad(p: Vector3, r: number, h: number, tone: number, seed: number) {
    const cap: number[] = []
    const count = r > 2.3 ? 12 : 7
    const ring = Array.from({ length: count }, (_, i) => {
      const a = (i * 2 * Math.PI) / count + seed
      const w = r * (0.81 + 0.31 * hash(seed + i))
      cap.push(
        point(P(p.x + w * 0.75 * Math.cos(a), p.y + h * (0.53 + 0.35 * hash(seed + i + 0.35)), p.z + w * 0.75 * Math.sin(a)), [
          Paint.Needle,
          tone * (1.15 + 0.4 * hash(seed + i + 0.18)),
          0,
        ]),
      )
      return point(P(p.x + w * Math.cos(a), p.y + 0.41 * h * hash(seed + i + 0.2), p.z + w * Math.sin(a)), [
        Paint.Needle,
        tone * (0.59 + 0.43 * hash(seed + i + 0.4)),
        0,
      ])
    })
    const top = point(P(p.x + r * 0.12, p.y + h * 1.09, p.z), [Paint.Needle, 1.52 * tone, 0])
    const low = point(P(p.x, p.y - 0.52 * h, p.z), [Paint.Needle, 0.46 * tone, 0])
    for (let i = 0; i < count; i++) {
      const a = ring[i],
        b = ring[(i + 1) % count]
      const u = cap[i],
        v = cap[(i + 1) % count]
      idx.push(a, u, b, b, u, v, u, top, v, a, b, low)
    }
  }
  function pine(x: number, z: number, h: number, seed: number) {
    root(x, z, 0.72 * h)
    const base = P(x, height(x, z) - 0.84, z)
    const fork = base.clone().add(P((hash(seed) - 0.5) * h * 0.44, h * 0.53, 0))
    beam(base, fork, h * 0.046, bark, h * 0.026)
    for (let j = 0; j < 5; j++) {
      const a = seed + j * 2.4,
        r = j ? h * (0.2 + 0.26 * hash(seed + j)) : 0
      const head = fork.clone().add(P(r * Math.cos(a), h * (j ? 0.21 + 0.16 * hash(seed + j + 0.1) : 0.43), r * Math.sin(a)))
      beam(fork, head, h * 0.021, bark, h * 0.009)
      pad(head, h * (0.23 + 0.12 * hash(seed + j + 0.3)), h * 0.23, 0.91 + 0.63 * hash(seed + j + 0.6), seed + j)
      // Looser sunlit shoots along the outside of each crown.
      if (j > 0) {
        const tuft = head.clone().add(P(0.22 * h * Math.cos(a), h * 0.025, 0.22 * h * Math.sin(a)))
        pad(tuft, h * 0.18, h * 0.14, 1.28, seed + j + 4)
        const sprig = head.clone().add(P(-0.2 * h * Math.sin(a), h * 0.09, 0.2 * h * Math.cos(a)))
        pad(sprig, h * 0.14, h * 0.13, 1.37, seed + j + 9)
      }
    }
  }
  for (let k = 1; k < 500; k++) {
    const x = -101 + 216 * hash(k + 0.1),
      z = -16 + 97 * hash(k + 0.2)
    const r = radius(x, z)
    if (z < 22 && Math.abs(x) < 54) continue
    if (r < 30 || r > 79 || (x > -45 && x < 15 && z < 64 && hash(k + 0.3) < 0.68)) continue
    const size = 1.2 + 3.1 * hash(k + 0.4)
    if (k % 7 === 0 && r < 67) pine(x, z, 5.8 + size, k)
    else {
      root(x, z, 1.24 * size)
      pad(P(x, height(x, z) + 0.27, z), size, size * 0.62, 0.86 + hash(k + 0.8), k)
    }
  }
  // Clusters on the exposed south-facing slope, leaving the gate approach clear.
  for (let k = 0; k < 34; k++) {
    const x = -55 + 86 * hash(k + 0.18),
      z = 28 + 49 * hash(k + 0.98)
    for (let j = 0; j < 5; j++) {
      const u = x + 9 * (hash(k * 5 + j + 0.25) - 0.5),
        w = z + 5 * (hash(k * 5 + j + 0.64) - 0.5)
      const t = (w - 24) / 49
      if (Math.abs(u - (-10 + 35 * Math.sin(6.6 * t) - t * 24)) < 5) continue
      root(u, w, 2.7)
      pad(P(u, height(u, w) + 0.22, w), 0.87 + hash(k + j + 0.1) * 2.04, 1 + hash(k + j + 0.6), 1.1 + hash(k + j + 0.4), 1300 + k * 5 + j)
    }
  }
  for (const [x, z, h] of [
    [-60, 4, 9],
    [-46, 29, 8],
    [3, 25, 8.5],
    [8, 26, 6],
    [24, 40, 8.6],
    [29, 19, 10],
    [40, 14, 9],
    [52, 17, 11],
    [63, 6, 9],
    [74, 17, 9],
  ])
    pine(x, z, h, x + 63)

  const [x, z] = at(CASTLE.yaw, CASTLE.d)
  return done().applyMatrix4(new Matrix4().makeRotationY(-CASTLE.yaw * RAD).setPosition(x, 1.5, z))
}

// The same sky fill, sun and atmospheric perspective on all three batches.
// Recover a warm lamp spectrum from the sand even under a cool sky.
export const coastalLight = /* glsl */ `
  ${commonGLSL}
  ${solar}
  uniform float uLit;
  vec3 lampTint(){
    vec3 tint = c_sand+c_sun;
    float warmth = clamp(sqrt(tint.g/max(.001,tint.r)),.52,.69);
    return vec3(1.,warmth,warmth*warmth*.78);
  }
  vec3 daylight(vec3 n){
    float facing = smoothstep(-.24,.86,dot(n,uCoastSun));
    vec3 fill = c_amb*.54+c_skyLow*.13+c_cloud*.05+c_sun*.07;
    return fill*(1.+.26*n.y) + c_sun*(.085+.60*facing)*sunshine();
  }
  // Light skims edges facing away from the viewer at low altitude.
  vec3 rimLight(vec3 p){
    vec3 ray = normalize(p-cameraPosition);
    float back = smoothstep(-.25,.78,dot(ray,uCoastSun));
    float low = (1.-smoothstep(.24,.73,uCoastSun.y))*sunshine();
    return mix(c_sun,c_skyLow,.23)*low*back;
  }
  float bevel(float drop, float width, float footprint){
    float px = max(.001,footprint);
    return clamp((width-drop)/px+.5,0.,1.)*min(1.,width/px);
  }
  vec4 coastAir(vec3 rgb, vec3 p, float mist, float paint){
    vec3 v = normalize(p-cameraPosition);
    vec3 air = skyGrad(normalize(vec3(v.x,.035,v.z)));
    return vec4(mix(clamp(rgb,0.,4.),air,mist+.085*(1.-smoothstep(0.,19.,p.y))),cameraPosition.y<0. ? 1. : paint);
  }`

export const castleMaterial = (uniforms: Record<string, IUniform>) =>
  new ShaderMaterial({
    uniforms: coastUniforms(uniforms),
    side: DoubleSide,
    vertexShader: `attribute vec4 aPaint; varying vec3 vN, vP; varying vec4 vF;
    void main(){ vN = normal; vP = position; vF = aPaint; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `
    ${coastalLight}
    varying vec3 vN, vP; varying vec4 vF;
    void main(){
      vec3 n = normalize(vN);
      if(dot(n,cameraPosition-vP)<0.) n=-n;
      vec2 uv = vec2(vP.z-.42*vP.x,vP.y);
      vec3 fleck = brush(uv*vec2(.036,.054));
      float wash = brush(uv*vec2(.013,.029)).g;
      vec3 c = daylight(n);
      vec3 rim = rimLight(vP);
      float cap = bevel(vF.w,.48,fwidth(vF.w));
      float surface = floor(vF.x+.5);
      if(surface==${Paint.Stone}.){
        // Rubble and lime render in uneven courses, coarser stains at the foot.
        float y = uv.y*1.6 + (fleck.g-.5)*.62;
        vec2 block = vec2(uv.x*.79+floor(y)*.45,y);
        float grain = fract(52.982*fract(dot(floor(block),vec2(.067,.00584))));
        float stonework = (grain-.5)*(1.-smoothstep(.26,1.,fwidth(y)));
        float patina = smoothstep(.28,.65,wash+.24*fleck.g-.1);
        c *= mix(c_sand,c_foam,.10+.16*patina)*(1.02+.33*stonework+.48*patina+.16*fleck.b);
        if(vP.x>620.){
          c *= .47+.53*smoothstep(28.,38.,vP.y);
          c *= mix(c_sand*1.63,c_foam,.30+.56*patina);
        }
        c += c_sand*c_sun*(.06+.13*sunshine())*(.5+patina);
        c += rim*cap*.55;
      } else if(surface==${Paint.Earth}. || surface==${Paint.Needle}.){
        vec3 leaf = mix(c_sand*c_shallow.rgr, c_sand*.47, .47);
        c *= (surface==${Paint.Needle}. ? leaf*.26 : mix(leaf*.51,c_sand*.55,.42))*(.74+.54*wash+.16*fleck.b);
        if(surface==${Paint.Needle}.){
          vec3 twig = brush(uv*vec2(.27,.38));
          c *= .44+1.18*twig.g;
          c += c_sand*sunshine()*.069*smoothstep(.35,.68,twig.g+.16*n.y);
          float fringe = 1.-abs(dot(n,normalize(cameraPosition-vP)));
          c += (rim*.116+c_sun*sunshine()*.063)*(.22+.78*fringe)*(.23+1.24*twig.g);
        } else {
          float grass = brush(vP.xz*.102).g;
          c *= .56+.81*smoothstep(.26,.69,wash+.49*(grass-.5)+.39*(fleck.g-.5));
        }
      } else if(surface==${Paint.Bark}.) {
        c *= c_sandDark*(.48+.38*fleck.b);
        c += rim*.12*(1.-abs(dot(n,normalize(cameraPosition-vP))));
      }
      else if(surface==${Paint.Straw}.) c *= c_sand*(.79+.33*fleck.b);
      else if(surface==${Paint.Flag}.) c *= c_sand.rrr*c_sand.rbb*c_sand.rbb*2.9;
      else if(surface==${Paint.Metal}.) c *= c_cloudShade*.48;
      else c *= .88;
      c *= vF.y;
      c += lampTint()*vF.z*uLit*(.15+.42*wash);
      gl_FragColor = coastAir(c,vP,.048+.092*smoothstep(150.,740.,length(vP.xz)),.25);
    }`,
  })
