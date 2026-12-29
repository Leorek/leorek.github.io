// The town behind the beach, the footbridge at the river mouth, the promenade with its palms, and the evening
// lights. All drawn here: no signs, no names, and simplified on purpose, because the water is the star.
import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  Mesh,
  OneFactor,
  Points,
  ShaderMaterial,
  ZeroFactor,
  type IUniform,
  type Vector3,
} from 'three'
import { cloudMirror } from './clouds'
import { bay, hash, kit, coastUniforms, coastalLight, lime, P, Paint, type Finish } from './coast'

const GROUND = 3
/** The shoreline turns inland just short of the river. */
const frontZ = (x: number) => Math.max(76 - bay(x), 4 - x * 0.2)

// A facade is a run around a block in plan. Build only the faces seen from
// the beach or its reflection. Use metres on each run to filter the finer
// things (mullions, shutters and balusters) in the fragment shader.
const enum Skin {
  Solid,
  Flats,
  End,
  Shop,
  Rail,
  Cloth,
  Glass,
  Plant,
  Slats,
}
type Plan = [number, number]
export function townGeometry() {
  const pos: number[] = [],
    normals: number[] = [],
    wall: number[] = [],
    look: number[] = [],
    idx: number[] = []
  function block(x: number, z: number, turn: number, width: number, depth: number, floors: number, k: number, near: boolean) {
    const c = Math.cos(turn),
      s = Math.sin(turn)
    const w = width / 2,
      d = depth / 2
    const h = 4 + 3 * floors
    const brick = k % 4 === 1 || k % 7 === 0 || k === 3
    const finish = brick ? 1 : k % 4 === 0 ? 0.48 : 0.07
    const family = k % 4
    function panel(a: Plan, b: Plan, y: number, height: number, skin: Skin, tint: number, gain: number, reach = 0, drop = 0) {
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        length = Math.hypot(dx, dz)
      const nx = dz / length,
        nz = -dx / length
      const start = pos.length / 3,
        seed = Math.floor((k + hash(a[0] + a[1] * 3.1)) * 67)
      for (let i = 0; i < 4; i++) {
        const end = i === 1 || i === 2
        const base = i < 2
        const u = (end ? b[0] : a[0]) + (base ? nx * reach : 0)
        const v = (end ? b[1] : a[1]) + (base ? nz * reach : 0)
        pos.push(x + c * u - s * v, GROUND + y + (base ? -drop : height), z + s * u + c * v)
        normals.push(c * nx - s * nz, 0, s * nx + c * nz)
        wall.push(end ? length : 0, base ? 0 : height, length, height)
        look.push(skin, tint, gain, seed)
      }
      idx.push(start, start + 1, start + 2, start, start + 2, start + 3)
    }
    const solid = (a: number, b: number, y: number, du: number, dv: number, dy: number, tint: number, gain = 1) => {
      panel([a, b + dv], [a, b], y, dy, Skin.Solid, tint, gain)
      panel([a, b], [a + du, b], y, dy, Skin.Solid, tint, gain)
      panel([a + du, b], [a + du, b + dv], y, dy, Skin.Solid, tint, gain)
    }
    // A recessed shopfront under pilotis, then a different end and sea facade.
    panel([-w + 1, d], [-w + 1, -d + 1.4], -2, 6, Skin.Shop, finish, 0.62)
    panel([-w + 1, -d + 1.4], [w, -d + 1.4], -2, 6, Skin.Shop, finish, 0.62)
    const wraps = family === 1 || family === 2
    panel([-w, d], [-w, -d], 4, h - 4, wraps ? Skin.Flats : Skin.End, finish, wraps ? 0.74 : 1)
    panel([-w, -d], [w, -d], 4, h - 4, Skin.Flats, finish, near ? 0.76 : 0.91)
    solid(-w - 0.2, -d - 0.24, 3.55, width + 0.35, depth + 0.46, 0.55, finish)
    // Lift house, stepped penthouse and the shadow line of the parapet.
    solid(-w - 0.22, -d - 0.23, h - 0.19, width + 0.44, depth + 0.46, 0.76, 0)
    solid(-w * 0.8, -d * 0.61, h, width * 0.76, depth * 0.69, 1.58, finish, 0.94)
    const core = -w * 0.71 + w * 0.86 * hash(k + 0.71)
    solid(core, -d * 0.23, h + 1.55, width * 0.32, depth * 0.42, 2.1, finish)
    solid(core - 0.26, -d * 0.23 - 0.24, h + 3.62, width * 0.32 + 0.52, depth * 0.42 + 0.48, 0.24, 0)
    // Vents and tanks break up the penthouse silhouette on both rows.
    for (let j = 0; j < 1 + (k % 3); j++) {
      const a = w * (0.22 + j * 0.19)
      const y = h + 1.53
      const size = 0.84 + 1.24 * hash(j + k * 4.3)
      solid(a, -d * 0.46, y, 1.3, 1.58, size, 0, 0.87)
      solid(a - 0.12, -d * 0.46 - 0.1, y + size, 1.54, 1.78, 0.21, 0, 0.64)
    }
    if (!near) {
      // Only the upper storeys of the second and third rows clear the
      // foreground roofs. Keep the same overhang, returns and rail finish.
      for (let f = Math.max(0, floors - 6); f < floors; f++) {
        const y = 4 + 3 * f
        const reach = 1.6
        const a: Plan = [-w - (wraps ? reach : 0), -d - reach]
        const b: Plan = [w, -d - reach]
        const side: Plan = [a[0], wraps ? d : -d]
        for (const [start, end] of [[side, a], [a, b]]) {
          panel(start, end, y - 0.22, 0.38, Skin.Solid, finish, 1)
          panel(start, end, y + 0.16, 0.91, family < 2 ? Skin.Rail : Skin.Glass, finish, 0.89)
        }
      }
      return
    }
    for (let j = 0; j <= 6; j++) solid(-w + (j * (width - 0.64)) / 6, -d - 0.34, -0.6, 0.64, 0.81, 4.35, finish)
    for (let j = 1; j <= 3; j++) solid(-w, -d + (j * (depth - 0.76)) / 3, -0.6, 0.64, 0.76, 4.35, finish)
    // A stair spine divides the terraces. Some stacks turn the corner,
    // others stop short, or step back below an open roof terrace.
    const rib = family === 0 ? -w * 0.42 : 0.22 * w
    if (family === 0) {
      for (const q of [-1, 1]) solid(q * w * 0.88, -d - 2, 3.8, 1.08, 2.1, h - 3, finish)
      panel([rib + 0.56, -d - 1.94], [rib + 1.89, -d - 1.94], 4, h - 4, Skin.End, finish, 0.78)
    }
    if (family !== 2) solid(rib, -d - 1.9, 3.68, family === 0 ? 2.45 : 0.78, 2.1, h - 3, finish)
    if (!wraps) solid(-w - 0.38, -d + 0.48, 3.7, 0.6, 1.4, h - 3, finish)
    if (family === 0 || family === 3) {
      for (let i = 0; i <= 4; i++) solid(-w * 0.82 + i * width * 0.17, -d - 0.44, h + 0.44, 0.2, 0.3, 2.08, 0)
      solid(-w * 0.84, -d - 0.54, h + 2.42, width * 0.72, 1.2, 0.24, 0)
    }
    for (let f = 0; f < floors; f++) {
      const y = 4 + 3 * f
      const setback = f === floors - 1 && family !== 2
      const r = setback ? 1 : family === 2 ? 2.18 : 1.73
      const rail = family === 1 ? Skin.Slats : family === 0 ? Skin.Rail : Skin.Glass
      function terrace(path: Plan[]) {
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1],
            b = path[i]
          // Dark soffit returns all the way to the recessed doors.
          panel(a, b, y - 0.24, 0.03, Skin.Solid, finish, 0.46, -r - 0.06, 0.04)
          panel(a, b, y - 0.23, 0.39, Skin.Solid, brick ? 0.87 : 0, 1.06)
          panel(a, b, y + 0.16, 0.91, rail, finish, 0.94)
        }
      }
      if (wraps) {
        const chamfer = family === 2 ? 1.94 : 0.45
        terrace([
          [-w, d - 1],
          [-w - r, d - 1],
          [-w - r, -d - r + chamfer],
          [-w - r + chamfer, -d - r],
          [w - 0.2, -d - r],
          [w - 0.2, -d],
        ])
      } else {
        const span = (width - 1.8) / 3
        for (let j = 0; j < 3; j++) {
          const a = -w + 0.75 + j * span,
            b = a + span - (family === 3 ? 1.18 : 0.38)
          terrace([
            [a, -d],
            [a, -d - r],
            [b, -d - r],
            [b, -d],
          ])
        }
      }
      // Individual canvas blinds, pots and occasional laundry, kept off the skyline.
      for (let j = 0; j < 5; j++) {
        const seed = k * 117 + f * 5 + j
        const a = -w + 0.8 + (j * (width - 1.6)) / 5,
          b = a + (width - 1.6) * 0.17
        if (hash(seed) < 0.19) {
          const fall = 0.47 + 0.84 * hash(seed + 0.6),
            cloth = hash(k + 0.94)
          panel([a, -d - 0.08], [b, -d - 0.08], y + 2.64, 0.04, Skin.Cloth, cloth, 1, r + 0.14, fall)
          panel([a, -d - r - 0.22], [b, -d - r - 0.22], y + 2.42 - fall, 0.23, Skin.Cloth, cloth, 0.8)
        } else if (hash(seed + 0.3) < 0.24) {
          const pot = -d - r + 0.25
          solid(a, pot, y + 0.74, 1.15, 0.42, 0.53, 0.96, 0.66)
          panel([a - 0.18, pot + 0.13], [a + 1.33, pot + 0.13], y + 1.12, 0.55 + 0.57 * hash(seed), Skin.Plant, hash(seed), 1)
        } else if (hash(seed + 0.7) < 0.085) {
          panel([a, -d - r - 0.05], [a + 1.4, -d - r - 0.05], y + 0.21, 0.91, Skin.Cloth, hash(seed + 0.2), 1.12)
        } else if (hash(seed + 0.1) < 0.14) {
          const seat = -d - r + 0.69
          panel([a, seat], [a + 0.77, seat], y + 0.65, 0.78, Skin.Slats, finish, 0.63, 0.17)
          panel([a + 1, seat], [a + 1.74, seat], y + 0.65, 0.71, Skin.Slats, finish, 0.77, 0.11)
        }
      }
    }
  }
  let k = 0
  for (const [back, low, high, gap] of [
    [0, 6, 10, 7],
    [44, 7, 13, 12],
    [96, 7, 15, 26],
  ]) {
    for (let x = 212 - back * 0.4; x < 590;) {
      k++
      const w = 22 + 24 * hash(k + 0.11)
      const mid = x + w * 0.42
      const turn = Math.atan2(frontZ(mid + 12) - frontZ(mid - 12), 24)
      const floors = Math.round(low + (high - low) * hash(k + 0.31) ** 1.3)
      block(
        mid - Math.sin(turn) * back,
        frontZ(mid) + Math.cos(turn) * back + 5 * hash(k + 0.61),
        turn,
        w,
        14 + 4 * hash(k + 0.21),
        floors,
        k,
        !back && k <= 7,
      )
      x += (w + gap * (0.4 + 1.2 * hash(k + 0.81))) * Math.cos(turn)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  g.setAttribute('aWall', new BufferAttribute(new Float32Array(wall), 4))
  g.setAttribute('aLook', new BufferAttribute(new Float32Array(look), 4))
  g.setIndex(idx)
  return g
}

export const townMaterial = (uniforms: Record<string, IUniform>) =>
  new ShaderMaterial({
    uniforms: coastUniforms(uniforms),
    side: DoubleSide,
    vertexShader: /* glsl */ `
    attribute vec4 aWall, aLook; varying vec3 vP, vN; varying vec4 vW, vC;
    void main(){ vP = position; vN = normal; vW = aWall; vC = aLook; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `
    ${coastalLight}
    varying vec3 vP, vN; varying vec4 vW, vC;
    float dice(vec2 p){
      vec3 q = fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      q += dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    // Pixel integral of a repeating stripe, including intervals that cross
    // a cell boundary. A distant balustrade resolves to its mean coverage.
    float stripe(float x, float width, float footprint){
      float dx=max(.001,footprint);
      vec2 ends=x+vec2(-.5,.5)*dx+.5*width;
      vec2 area=floor(ends)*width+min(fract(ends),width);
      return clamp((area.y-area.x)/dx,0.,1.);
    }
    void main(){
      float skin=floor(vC.x+.5), tint=vC.y;
      vec3 n=normalize(vN);
      vec3 light=daylight(n)*vC.z;
      vec3 rim=rimLight(vP)*smoothstep(4.,20.,vP.y);
      float facing=dot(n,uCoastSun);
      vec3 brick=light*c_sand.rgb*c_sand.rgb*1.83;
      vec3 cream=light*mix(c_sand*1.55,c_foam,.28);
      vec3 stucco=mix(mix(light,cream,smoothstep(0.,.48,tint)),brick,smoothstep(.48,1.,tint));
      vec3 glass=c_skyMid*.19+light*.12+c_land*.11;
      vec2 wallUV = vec2(vP.x+vP.z*.65,vP.y);
      float stain = brush(wallUV*vec2(.047,.012)).g;
      stucco *= .84+.31*stain;
      vec3 c=stucco;
      vec2 px=fwidth(vW.xy);
      if(skin==${Skin.Solid}.){
        float cap=bevel(vW.w-vW.y,.22,px.y);
        float side=dot(vec3(-n.z,0.,n.x),uCoastSun);
        float edge=bevel(side>0. ? vW.z-vW.x : vW.x,.19,px.x);
        c+=rim*(.52*cap+.29*abs(side)*edge)*smoothstep(.12,.37,vW.w);
      } else if(skin==${Skin.Rail}. || skin==${Skin.Glass}. || skin==${Skin.Slats}.){
        float rail=stripe(vW.y-.85,.125,px.y);
        float post=stripe(vW.x/1.53,.071,px.x/1.53);
        float foot=1.-smoothstep(.17-px.y*.5,.17+px.y*.5,vW.y);
        vec3 panel=skin==${Skin.Glass}. ? mix(glass,light,.12) : mix(stucco,glass,.25);
        if(skin==${Skin.Slats}.) panel = mix(glass,stucco,stripe(vW.x*2.35,.38,px.x*2.35));
        c=mix(panel,mix(light,stucco,.58),max(foot,max(rail,post)))+rim*.62*rail;
      } else if(skin==${Skin.Plant}.){
        vec2 p = vW.xy/vW.zw;
        float leaf = brush(vec2(vP.x+vP.z,vP.y)*.41).g;
        if(length((p-.5)*vec2(1.45,1.47))>.69+.82*(leaf-.5)) discard;
        c=light*c_sand*c_shallow.rgr*(.21+.53*leaf)+rim*.12;
      } else if(skin==${Skin.Cloth}.){
        c=mix(c_sand,c_shallow*.62,tint)*light*(.9+.2*stripe(vW.x*2.,.49,px.x*2.));
      } else if(skin!=${Skin.Solid}.){
        bool shop=skin==${Skin.Shop}., endWall=skin==${Skin.End}.;
        vec2 cell=vec2(vW.z/max(1.,floor(vW.z/(shop?5.:3.65)+.5)),shop?6.:3.);
        vec2 uv=vW.xy/cell, fw=px/cell;
        vec2 id=floor(uv)+floor(vC.w+.5);
        float choice=dice(id+3.), shutter=dice(id+51.);
        float when=dice(id+14.);
        float lit=smoothstep(.86*when,.86*when+.12,uLit)*step(choice,shop?.62:.35);
        float width=endWall?.38:(shop?.88:.73);
        float pane=stripe(uv.x-.5,width,fw.x)*stripe(uv.y-(shop?.62:.54),shop?.53:(endWall?.46:.71),fw.y);
        float frame=stripe(uv.x-.5,.043,fw.x);
        float curtain=stripe(uv.x-.29,.24,fw.x)*step(.64,choice);
        // The overhang casts a longer shadow down the pane at high sun.
        float shadow=clamp(.6*uCoastSun.y/max(.12,facing),.12,.86);
        float shade=smoothstep(.86-shadow,1.05-shadow,fract(uv.y));
        c *= 1.-(endWall?.12:.35)*shade;
        vec3 inside=glass*(.47+.72*when);
        inside=mix(inside,stucco*.82,curtain*.69)*(1.-.21*shade);
        // A pool of light on the back wall, partly screened by the
        // frame and curtains. Fade the recess into its average at distance.
        vec2 room=fract(uv)-vec2(.37+.26*when,.52);
        float pool=1.-smoothstep(.07,.46,length(room));
        float depth=mix(.72,.26+.88*pool,1.-smoothstep(.14,.55,fw.x));
        inside+=lampTint()*lit*(.48+.65*shutter)*depth*(1.-.56*curtain);
        float blind=smoothstep(.27+.48*choice-fw.y,.27+.48*choice+fw.y,fract(uv.y))*step(.69,shutter);
        inside=mix(inside,stucco*.82,max(blind,.54*frame));
        c=mix(c,inside,pane);
      }
      gl_FragColor=coastAir(c,vP,.083+.22*smoothstep(180.,700.,length(vP.xz)),.30);
    }`,
  })

// The white footbridge is seen almost end-on. Its axis stays slightly
// turned so the fan of stays is legible from the camera on Santa Amalia.
const MAST = P(577, 1, -240)
const LAND = P(500, 4.6, -160)
const along = LAND.clone().sub(MAST).setY(0).normalize()
const across = P(-along.z, 0, along.x)
const bridge = (t: number, y: number, side = 0) => MAST.clone().lerp(LAND, t).setY(y).addScaledVector(across, side)
const level = (t: number) => 5.9 - 0.9 * (t - 0.18) ** 2
const stays = [
  ...Array.from({ length: 8 }, (_, i) => [46 - i * 1.72, 1.028 - i * 0.12]),
  ...Array.from({ length: 3 }, (_, i) => [45.6 - i * 2.7, -0.38 + i * 0.085]),
]
const iron: Finish = [Paint.Metal, 0.65, 0]
const wood: Finish = [Paint.Bark, 0.83, 0]
const thatch: Finish = [Paint.Straw, 0.86, 0]
const promenade = (x: number) => Math.max(49 - bay(x), -x * 0.318)
const lanterns = () => {
  const tips: Vector3[] = []
  for (let x = 208; x < 499; x += 13) tips.push(P(x, GROUND + 6.2, promenade(x) + 1.2))
  for (let i = 0; i <= 5; i++) tips.push(bridge(i / 5, level(i / 5) + 2.4, -2.36))
  return tips
}

export function shoreGeometry() {
  const { box, beam, face, point, idx, done } = kit()
  const turn = Math.atan2(along.z, along.x)
  const white: Finish = [Paint.Lime, 1.14, 0.68]

  // The split legs continue as a pair of flanges up the head of the pylon.
  for (const s of [-1, 1]) {
    const foot = bridge(0, 0.8, s * 4.85),
      shoulder = bridge(0, 28, s * 0.74)
    box(foot.clone().setY(-1), 4.3, 3.8, 3.4, lime, turn, 0.35)
    beam(foot, shoulder, 1.06, white, 0.76)
    beam(shoulder, bridge(0, 47, s * 0.39), 0.77, white, 0.45)
    beam(bridge(0, 26, s * 0.65), bridge(0, 47, s * 0.32), 0.41, iron, 0.26)
  }
  // An eased walk between two abutments, with shaded stringers, fascia and rail.
  for (const t of [-0.39, 1.16]) {
    box(bridge(t, -1), 10, level(t) + 1, 6.8, [Paint.Stone, 0.78, 0.08], turn, 1.26)
    box(bridge(t, level(t) - 0.42), 10.4, 0.51, 7, lime, turn)
  }
  for (let i = -8; i < 23; i++) {
    const a = i / 20,
      b = (i + 1) / 20
    const edge = (t: number, s: number, h: number) => bridge(t, level(t) + h, s)
    face(lime, edge(a, -2.45, 0), edge(b, -2.45, 0), edge(b, 2.45, 0), edge(a, 2.45, 0))
    for (const s of [-2.4, 2.4]) {
      face(iron, edge(a, s, -0.88), edge(b, s, -0.88), edge(b, s, 0), edge(a, s, 0))
      beam(edge(a, s, -0.2), edge(b, s, -0.2), 0.23, white)
      beam(edge(a, s, 0), edge(a, s, 1.27), 0.085, lime)
      for (const h of [0.62, 1.27]) beam(edge(a, s, h), edge(b, s, h), h > 1 ? 0.092 : 0.046, lime)
    }
  }
  for (const [y, t] of stays) {
    beam(bridge(t, level(t), -1.7), bridge(t, level(t) + 0.68, -1.7), 0.26, iron)
    box(bridge(0, y - 0.22), 1.6, 0.48, 1.83, iron, turn)
  }

  for (let x = 200; x < 500; x += 10) {
    const a = P(x, 2.35, promenade(x)),
      b = P(x + 10, 2.35, promenade(x + 10))
    const angle = Math.atan2(b.z - a.z, 10)
    const p = a.clone().lerp(b, 0.5),
      width = a.distanceTo(b)
    box(p, width + 0.08, 1.6, 1, [Paint.Stone, 0.92, 0.17], angle)
    box(p.clone().setY(3.92), width + 0.12, 0.23, 1.25, lime, angle)
    box(a, 1, 1.92, 1.3, lime, angle)
  }
  for (const p of lanterns()) {
    const low = p.y > 9 ? GROUND : p.y - 2.46
    const foot = p.clone().setY(low)
    beam(foot, p, 0.117, iron, 0.063)
    beam(foot, foot.clone().setY(low + 0.84), 0.21, iron, 0.16)
    beam(p.clone().setY(p.y - 0.38), p, 0.17, lime, 0.37)
    beam(p, p.clone().setY(p.y + 0.24), 0.46, iron, 0.1)
  }

  // Fan and date palms in three ranks of arching, folded fronds. The
  // drooping lower fans make the dark skirt under the fresher spears.
  function palm(x: number, z: number, h: number, k: number) {
    const lean = 3.9 * hash(k) - 1.95
    const trunk = (t: number) => P(x + lean * t * t, GROUND - 0.45 + h * t, z - 0.7 * Math.sin(t * 2.2))
    beam(trunk(0), trunk(0.32), 0.33, wood, 0.21)
    beam(trunk(0.32), trunk(0.66), 0.22, wood, 0.18)
    beam(trunk(0.66), trunk(0.93), 0.19, wood, 0.24)
    beam(trunk(0.9), trunk(1.02), 0.25, wood, 0.42)
    const size = 0.74 + 0.58 * hash(k + 0.84)
    const wind = hash(k + 0.48) * 2.08 - 0.91
    for (let i = 0; i < 19; i++) {
      const a = k + i * 2.4 + 0.48 * hash(k + 0.9 * i),
        dx = Math.cos(a),
        dz = Math.sin(a)
      const tier = i % 3,
        length = size * (3.17 + 1.15 * hash(k + i + 0.24)) * (tier === 2 ? 0.65 : 1)
      const rise = [4.6, 7.3, 2.4][tier] + 2.8 * hash(i + k)
      const bend = [6.8, 7.3, 5.8][tier] + hash(i + k + 0.1) - 0.42
      const leaf: Finish = [Paint.Needle, (tier === 1 ? 1.56 : 0.84) + 0.52 * hash(k + i + 0.9), 0]
      const frond = (t: number, side: number) => {
        const w = Math.sin(Math.PI * t) * side * 0.36 * size
        const reach = t * length + Math.abs(w) * 0.93
        return trunk(1).add(P(dx * reach - w * dz + wind * t * t, size * t * (rise - bend * t) - Math.abs(w) * 1.35, dz * reach + w * dx))
      }
      // Share vertices along the curved spine for a smooth play of
      // light. Shorten alternate leaflets, keeping a solid central fold.
      const segments = x < 355 ? 12 : 7
      let spine = point(trunk(1), leaf)
      const sides = [spine, spine]
      for (let j = 1; j <= segments; j++) {
        const t = j / segments
        const tip = point(frond(t, 0), leaf)
        for (let side = 0; side < 2; side++) {
          const spread = j % 2 ? 0.54 + 0.29 * hash(i + side * 9 + j) : 1
          const p = frond(t, side ? spread : -spread)
          p.y -= spread * 0.46 * Math.sin(t * Math.PI) * hash(j + i + 0.3)
          const edge = j === segments ? tip : point(p, leaf)
          const old = sides[side]
          // Consistent winding on the two halves of the leaf.
          if (j < segments) idx.push(spine, side ? tip : edge, side ? edge : tip)
          if (j > 1) idx.push(spine, side ? edge : old, side ? old : edge)
          sides[side] = edge
        }
        spine = tip
      }
    }
  }
  for (let i = 0, x = 212; x < 500; i++, x += 7 + 8 * hash(i + 0.3)) {
    palm(x, promenade(x) + 3 + 1.6 * hash(i + 0.6), 8.6 + 6.4 * hash(i + 0.9), i + 50)
  }

  // Each reed canopy has a weighted rim. Stagger the pairs along the sand.
  for (let i = 0; i < 9; i++) {
    const x = 262 + 8.5 * i + 3 * hash(i + 0.2)
    const z = 34 - bay(x) + 6.3 * (i % 2)
    const h = GROUND + 1.9 + 0.38 * hash(i + 0.1),
      r = 1.65 + 0.56 * hash(i + 0.5)
    const top = P(x, h + 1.12, z)
    beam(P(x, GROUND - 1, z), top, 0.09, wood)
    const rim = (j: number, drop: number) => {
      const a = (j * Math.PI) / 7
      return P(x + Math.cos(a) * r, h - drop + 0.16 * Math.cos(a + i) + 0.12 * hash(i + (j % 14)), z + Math.sin(a) * r)
    }
    for (let j = 0; j < 14; j++) {
      face(thatch, top, rim(j, 0), rim(j + 1, 0))
      face([Paint.Straw, 0.54, 0], rim(j, 0), rim(j, 0.27), rim(j + 1, 0.27), rim(j + 1, 0))
    }
    beam(top, top.clone().setY(h + 1.45), 0.23, thatch, 0.12)
  }
  // A low fringe of sand and stones below the seaward abutment.
  for (let i = 0; i < 31; i++) {
    const p = bridge(-0.4 + 0.31 * hash(i + 0.04), 0.19, 3.4 + 8.9 * hash(i + 0.7))
    const r = 0.48 + 1.7 * hash(i + 0.21)
    box(p, r, r * 0.56, 1.36 * r, [Paint.Stone, 0.41 + 0.48 * hash(i), 0], i, 0.54)
  }
  // Chiringuito: open serving bays, a long hip roof and a shaded terrace.
  const bar = (x: number, y: number, z: number) => P(372 + 0.7648 * x + 0.6442 * z, GROUND + y, 39 - bay(372) - 0.6442 * x + 0.7648 * z)
  box(bar(0, -0.8, 0), 13, 1.84, 6, lime, -0.7)
  box(bar(0, 0.94, 0), 13.3, 0.19, 6.3, wood, -0.7)
  box(bar(0, 1.1, 0.65), 10.4, 2.1, 2.7, wood, -0.7)
  for (const s of [-1, 1]) {
    for (const x of [-6.25, -3, 0, 3, 6.25]) beam(bar(x, 1, s * 2.8), bar(x, 3.2, s * 2.8), 0.13, lime)
    face(thatch, bar(-8, 3, s * 4.3), bar(8, 3, s * 4.3), bar(4, 5.25, 0), bar(-4, 5.25, 0))
    face(thatch, bar(s * 8, 3, -4.3), bar(s * 8, 3, 4.3), bar(s * 4, 5.25, 0))
    box(bar(0, 2.65, s * 4.22), 16, 0.38, 0.28, thatch, -0.7)
    box(bar(s * 7.9, 2.65, 0), 0.26, 0.38, 8.6, thatch, -0.7)
  }
  return done()
}

// Expand each stay into a ribbon in clip space. The ends remain anchored
// in world space, but even a subpixel stay covers a whole filter footprint.
function cables(uniforms: Record<string, IUniform>) {
  const pos: number[] = [],
    directions: number[] = [],
    sides: number[] = []
  for (const [y, t] of stays) {
    const a = bridge(0, y),
      b = bridge(t, level(t) + 0.23, -1.7)
    const line = b.clone().sub(a)
    for (const vertex of [-1, -2, 2, -1, 2, 1]) {
      pos.push(...(Math.abs(vertex) === 1 ? a : b).toArray())
      directions.push(...line.toArray())
      sides.push(Math.sign(vertex))
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('aLine', new BufferAttribute(new Float32Array(directions), 3))
  g.setAttribute('aSide', new BufferAttribute(new Float32Array(sides), 1))
  const mesh = new Mesh(
    g,
    new ShaderMaterial({
      uniforms: coastUniforms(uniforms),
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
      blending: CustomBlending,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
      vertexShader: /* glsl */ `
      attribute vec3 aLine; attribute float aSide; uniform vec2 uRes;
      varying vec2 vEdge; varying vec3 vP;
      void main(){
        vP=position;
        vec4 q=projectionMatrix*viewMatrix*vec4(position,1.);
        vec4 dir=projectionMatrix*viewMatrix*vec4(aLine,0.);
        vec2 axis=normalize((dir.xy*q.w-q.xy*dir.w)*uRes);
        float radius=.19*projectionMatrix[1][1]*uRes.y*.5/q.w;
        vEdge=vec2(aSide*(radius+1.25),radius);
        q.xy+=vec2(-axis.y,axis.x)*vEdge.x*2.*q.w/uRes;
        gl_Position=q;
      }`,
      fragmentShader: /* glsl */ `
      ${coastalLight}
      varying vec2 vEdge; varying vec3 vP;
      void main(){
        float x=abs(vEdge.x), r=vEdge.y;
        float coverage=clamp(r+.64-x,0.,1.28)-clamp(.64-r-x,0.,1.28);
        vec3 c=daylight(normalize(cameraPosition-vP))+.12*lampTint()*uLit;
        gl_FragColor=vec4(coastAir(c,vP,.14,0.).rgb,coverage/1.28);
      }`,
    }),
  )
  mesh.layers.enableAll() // also in the wet-sand mirror, like its parent
  return mesh
}

/** Promenade and bridge lamps: soft warm points that come on one after another. */
export function lamps(uniforms: Record<string, IUniform>) {
  const p = [...lanterns(), bridge(0, 47.3)].flatMap((tip) => tip.toArray())
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3))
  g.setAttribute(
    'aTurn',
    new BufferAttribute(
      new Float32Array(p.length / 3).map((_, i) => hash(i + 0.4)),
      1,
    ),
  )
  const m = new Points(
    g,
    new ShaderMaterial({
      uniforms: coastUniforms(uniforms),
      transparent: true,
      depthWrite: false,
      blending: CustomBlending, // adds light and leaves the alpha alone: the paint filter reads it
      blendDst: OneFactor,
      blendSrcAlpha: ZeroFactor,
      vertexShader: /* glsl */ `
      attribute float aTurn; varying float vOn; uniform float uLit; uniform vec2 uRes;
      void main(){ vOn = smoothstep(aTurn*.6, aTurn*.6 + .3, uLit); gl_Position = projectionMatrix*viewMatrix*vec4(position+normalize(cameraPosition-position)*.84,1.);
        gl_PointSize = projectionMatrix[1][1]*uRes.y*.5*4.6/gl_Position.w*(cameraPosition.y < 0. ? .5 : 1.); if(vOn < .01) gl_Position = vec4(2.,2.,2.,1.); }`,
      fragmentShader: /* glsl */ `
      ${coastalLight}
      varying float vOn;
      void main(){ float d = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(lampTint()*1.5, vOn*(smoothstep(.34,.12,d) + .30*pow(max(1.-d,0.),2.))); }`,
    }),
  )
  m.frustumCulled = false
  m.add(cables(uniforms), cloudMirror(uniforms))
  return m
}
