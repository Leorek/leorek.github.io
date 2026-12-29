// Writing in the sand. Everything, the name and what visitors draw, is a stroke pressed into one
// height map; water softens that map and wears it away.
import {
  AddEquation,
  CustomBlending,
  GLSL3,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  BufferAttribute,
  LinearFilter,
  MaxEquation,
  Mesh,
  OneFactor,
  OrthographicCamera,
  RawShaderMaterial,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type WebGLRenderer,
} from 'three'
import { draw, pass } from './sim'
import { wavesGLSL } from './waves'

/** One short press, from a to b: radius and depth at each end. A negative depth heaps sand up instead. */
export type Dab = [ax: number, az: number, bx: number, bz: number, ra: number, rb: number, pa: number, pb: number]
const STRETCH = 1.5 // drawn out away from the lens, so grooves keep their width when seen from low down

/** What a stroke leaves around it: crumbs along the sides, and the little heap it pushes ahead when it stops. */
export function crumbs(d: Dab, end: boolean, rnd: () => number): Dab[] {
  const [ax, az, bx, bz, , r, , p] = d
  const l = Math.hypot(bx - ax, bz - az) || 1
  const [dx, dz] = [(bx - ax) / l, (bz - az) / l]
  const out: Dab[] = []
  if (rnd() < 0.12 * p) {
    const side = rnd() < 0.5 ? -1 : 1
    const [k, q] = [r * (0.7 + 0.35 * rnd()) * side, r * (0.4 + 0.3 * rnd())]
    const [x, z] = [bx - dz * k, bz + dx * k * STRETCH]
    out.push([x, z, x + dx * q, z + dz * q, q, q * 0.7, -0.4 - 0.5 * rnd(), -0.3])
  }
  if (end)
    for (const k of [-0.55, 0, 0.6]) {
      const [x, z] = [bx + (dx * (1 - Math.abs(k) * 0.4) - dz * k) * r, bz + (dz * (1 - Math.abs(k) * 0.4) + dx * k) * r * STRETCH]
      out.push([x, z, x, z, r * (0.6 - Math.abs(k) * 0.25), r * 0.4, -0.7 * p, -0.7 * p])
    }
  return out
}

const BATCH = 512

// The map is laid over the beach in perspective, as the lens sees it: fine at the visitor's feet, coarse far away.
// uArea: the lens on the ground, then sine and cosine of where it looks. uSpan: widest slope to the sides, 1/farthest, range of 1/distance, and the step slopes are read at.
const FAR = 14 // metres. A groove is thinner than a pixel out there, so strokes fade away on the way
const EDGE = 12 // where nothing is left of them
const areaGLSL = /* glsl */ `
uniform vec4 uArea; uniform vec4 uSpan;
/** Metres to the right of the lens and away from it. */
vec2 fromLens(vec2 xz){ vec2 d = xz-uArea.xy; return vec2(dot(d, uArea.wz), dot(d, vec2(uArea.z, -uArea.w))); }
`

export class Sand {
  a: WebGLRenderTarget
  b: WebGLRenderTarget
  area = { value: new Vector4(0, 0, 0, 1) }
  span = { value: new Vector4(1, 1 / FAR, 1, 0) }
  queue: Dab[] = []
  private wear: RawShaderMaterial
  private stamp: Mesh<InstancedBufferGeometry, RawShaderMaterial>
  private at = new InstancedBufferAttribute(new Float32Array(BATCH * 4), 4)
  private how = new InstancedBufferAttribute(new Float32Array(BATCH * 4), 4)
  private wind = 0
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)

  /** most: how many texels for a wide picture. reading: how far apart slopes are read, in metres. */
  constructor(
    private most: [number, number],
    private reading: number,
    waves: Record<string, IUniform>,
  ) {
    const make = () =>
      new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter })
    this.a = make()
    this.b = make()
    this.wear = pass(
      /* glsl */ `${wavesGLSL}
      ${areaGLSL}
      uniform sampler2D uPrev; uniform float uDt, uWind;
      void main(){
        vec2 e = 1./vec2(textureSize(uPrev, 0)), rf = vec2((vUv.x*2.-1.)*uSpan.x, 1.)/(uSpan.y + vUv.y*uSpan.z);
        vec2 p = uArea.xy + uArea.wz*rf.x + vec2(uArea.z, -uArea.w)*rf.y;
        vec2 v = texture2D(uPrev, vUv).rg, ed = edgeAt(p.x);
        float wet = smoothstep(-.02, .3, ed.x - p.y + (vn(p*7.)-.5)*.25);
        vec2 soft = (texture2D(uPrev, vUv+vec2(e.x*2.,0)).rg + texture2D(uPrev, vUv-vec2(e.x*2.,0)).rg + texture2D(uPrev, vUv+vec2(0,e.y*2.)).rg + texture2D(uPrev, vUv-vec2(0,e.y*2.)).rg)*.25;
        v = mix(v, soft, wet*min(uDt*9., .9));
        v = v*exp(-uDt*1.5*wet) - uDt*.10*wet - uWind;
        o = vec4(max(v, 0.), 0., 1.); }`,
      { ...waves, uPrev: { value: null }, uArea: this.area, uSpan: this.span, uDt: { value: 0 }, uWind: { value: 0 } },
    )
    const g = new InstancedBufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute('aAt', this.at)
    g.setAttribute('aHow', this.how)
    this.stamp = new Mesh(
      g,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        depthTest: false,
        depthWrite: false,
        blending: CustomBlending,
        blendEquation: MaxEquation,
        blendEquationAlpha: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        uniforms: { uArea: this.area, uSpan: this.span },
        vertexShader: /* glsl */ `precision highp float; ${areaGLSL} in vec3 position; in vec4 aAt, aHow; out vec2 vP; flat out vec4 vA, vH;
        void main(){ vec2 r = max(aHow.x, aHow.y)*vec2(1., ${STRETCH.toFixed(2)}), lo = min(aAt.xy, aAt.zw)-r, hi = max(aAt.xy, aAt.zw)+r;
          vP = mix(lo, hi, position.xy*.5+.5); vA = aAt; vH = aHow;
          vec2 q = fromLens(vP); gl_Position = vec4(q.x/uSpan.x, 2.*(1.-q.y*uSpan.y)/uSpan.z - q.y, 0., q.y); }`,
        fragmentShader: /* glsl */ `precision highp float; ${areaGLSL} in vec2 vP; flat in vec4 vA, vH; out vec4 o;
        void main(){ vec2 k = vec2(1., 1./${STRETCH.toFixed(2)}), p = (vP-vA.xy)*k, d = (vA.zw-vA.xy)*k;
          float t = clamp(dot(p,d)/max(dot(d,d), 1e-9), 0., 1.);
          float v = clamp(1.-length(p-d*t)/mix(vH.x, vH.y, t), 0., 1.), press = mix(vH.z, vH.w, t); vec2 q = fromLens(vP);
          v *= smoothstep(uSpan.y, uSpan.y*1.4, 1./q.y)*smoothstep(1., .94, abs(q.x)/(q.y*uSpan.x));
          o = vec4(v*max(press, 0.), v*max(-press, 0.), 0., 1.); }`,
      }),
    )
    this.stamp.frustumCulled = false
  }
  get texture() {
    return this.a.texture
  }
  /** Lays the map out from a lens at x, z. slope: how far to the sides it sees, per metre ahead. near: the first metre that matters. */
  cover(x: number, z: number, yaw: number, slope: number, near: number) {
    this.area.value.set(x, z, Math.sin(yaw), Math.cos(yaw))
    this.span.value.set(slope, 1 / FAR, 1 / near - 1 / FAR, this.reading)
    const [w, h] = slope < 0.6 ? [1024, 1024] : this.most
    for (const t of [this.a, this.b]) t.setSize(w, h)
  }
  /** Whether a stroke would show here. */
  reaches(x: number, z: number) {
    const { x: cx, y: cz, z: sin, w: cos } = this.area.value
    const ahead = (x - cx) * sin - (z - cz) * cos
    return ahead < EDGE && Math.abs((x - cx) * cos + (z - cz) * sin) < ahead * this.span.value.x * 0.96
  }
  clear(gl: WebGLRenderer) {
    for (const t of [this.a, this.b]) {
      gl.setRenderTarget(t)
      gl.setClearColor(0, 0)
      gl.clear()
    }
  }
  /** Wears the drawing down for dt seconds, then presses in whatever is waiting. */
  step(gl: WebGLRenderer, dt: number) {
    if (dt > 0) {
      this.wear.uniforms.uPrev.value = this.a.texture
      this.wear.uniforms.uDt.value = dt
      // the wind takes minutes. In rare small bites: the map is too coarse for a little every frame
      this.wind += dt * 0.002
      this.wear.uniforms.uWind.value = this.wind > 0.004 ? this.wind : 0
      if (this.wind > 0.004) this.wind = 0
      draw(gl, this.wear, this.b)
      ;[this.a, this.b] = [this.b, this.a]
    }
    const keep = gl.autoClear
    gl.autoClear = false
    while (this.queue.length) {
      const some = this.queue.splice(0, BATCH)
      some.forEach((d, i) => {
        this.at.set(d.slice(0, 4), i * 4)
        this.how.set(d.slice(4), i * 4)
      })
      this.at.needsUpdate = this.how.needsUpdate = true
      this.stamp.geometry.instanceCount = some.length
      gl.setRenderTarget(this.a)
      gl.render(this.stamp, this.cam)
    }
    gl.autoClear = keep
  }
  dispose() {
    this.a.dispose()
    this.b.dispose()
    this.wear.dispose()
    this.stamp.geometry.dispose()
    this.stamp.material.dispose()
  }
}

export const sandGLSL = /* glsl */ `
${areaGLSL}
uniform sampler2D uSand;
/** x: how deep a finger went, y: sand heaped up. */
vec2 pressed(vec2 xz){ vec2 q = fromLens(xz); if(q.y<=0.) return vec2(0.); vec2 u = vec2(q.x/(q.y*uSpan.x)*.5+.5, (1./q.y-uSpan.y)/uSpan.z); if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) return vec2(0.); return texture2D(uSand, u).rg; }
/** To height: a groove in the middle, sand pushed out along the sides. bank: how much of it stayed there. */
float relief(vec2 v, float bank){ return .55*bank*smoothstep(.05,.26,v.x)*smoothstep(.54,.32,v.x) - 1.3*smoothstep(.30,.84,v.x) + .62*smoothstep(.0,.6,v.y)*smoothstep(.5,.3,v.x); }
`
