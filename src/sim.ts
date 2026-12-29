// Small full-screen passes: the tiling brush noise (made once) and the living foam map.
import {
  ClampToEdgeWrapping,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RawShaderMaterial,
  RepeatWrapping,
  UnsignedByteType,
  WebGLRenderTarget,
  type IUniform,
  type WebGLRenderer,
} from 'three'
import { EDGE, wavesGLSL } from './waves'

const quad = new Mesh(new PlaneGeometry(2, 2))
quad.frustumCulled = false
const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1)

export const pass = (fragmentShader: string, uniforms: Record<string, IUniform>, outs = 1) =>
  new RawShaderMaterial({
    glslVersion: GLSL3,
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: `in vec3 position; out vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `precision highp float; precision highp sampler2D;\n#define texture2D texture\nin vec2 vUv; layout(location=0) out vec4 o; ${outs > 1 ? 'layout(location=1) out vec4 o2;' : ''}\n${fragmentShader}`,
  })

export function draw(gl: WebGLRenderer, m: RawShaderMaterial, target: WebGLRenderTarget | null) {
  quad.material = m
  gl.setRenderTarget(target)
  gl.render(quad, flat)
}

/** R foam lace, G soft cloud, B brush strokes, A bubbles. Tiles, so one texture feeds everything. */
export function makeNoise(gl: WebGLRenderer, size: number) {
  const rt = new WebGLRenderTarget(size, size, {
    type: UnsignedByteType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    anisotropy: 8,
  })
  const m = pass(
    /* glsl */ `
    vec2 h(vec2 p, float per){ p = mod(p, per); vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q += dot(q, q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
    float v(vec2 p, vec2 per){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
      #define H(a) h(mod(i+a, per)+7., 4096.).x
      return mix(mix(H(vec2(0)), H(vec2(1,0)), f.x), mix(H(vec2(0,1)), H(vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p, vec2 per){ float a = 0., w = .5; for(int i=0;i<6;i++){ a += v(p, per)*w; p *= 2.; per *= 2.; w *= .5; } return a/.984; }
    // walls between cells: thin threads that widen into a sheet as the threshold drops
    float lace(vec2 p, float per){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g = vec2(x,y); vec2 r = g + h(i+g, per) - f; float d = dot(r,r); if(d<a){ b=a; a=d; } else if(d<b) b=d; }
      return sqrt(b)-sqrt(a); }
    float bubbles(vec2 p, float per){ vec2 i = floor(p), f = fract(p); float a = 0.;
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g = vec2(x,y), k = h(i+g, per); float d = length(g + k - f), r = .12 + .34*fract(k.x*7.3+k.y*3.1);
        a = max(a, smoothstep(.09, 0., abs(d-r)) + .35*smoothstep(r, r*.6, d)); }
      return a; }
    void main(){
      vec2 p = vUv;
      vec2 w = vec2(fbm(p*6., vec2(6.)), fbm(p*6.+31., vec2(6.)))-.5, w2 = vec2(fbm(p*22., vec2(22.)), fbm(p*22.+57., vec2(22.)))-.5;
      vec2 q = p + w*.10 + w2*.022;
      float patchy = fbm(p*8.+3., vec2(8.));
      float l = 1.-smoothstep(0., .62, lace(q*8., 8.));
      l = max(l, (1.-smoothstep(0., .60, lace(q*19.+.3, 19.)))*(.62+.34*patchy));
      l = max(l, (1.-smoothstep(0., .60, lace(q*43.+.7, 43.)))*(.42+.40*patchy));
      l = l*.84 + .16*fbm(p*30., vec2(30.));
      float s = fbm(vec2(p.x*5., p.y*34.) + w.yx*2.2, vec2(5., 34.));
      s = mix(s, fbm(vec2(p.x*11., p.y*90.)+w*3., vec2(11., 90.)), .4);
      o = vec4(l, fbm(p*5., vec2(5.)), smoothstep(.25,.75,s), max(bubbles(q*38., 38.), .8*bubbles(q*84., 84.))); }`,
    {},
  )
  draw(gl, m, rt)
  m.dispose()
  return rt.texture
}

/** The run-up line, worked out once per frame for every x so sand, foam and writing share it. */
export class Swash {
  rt = new WebGLRenderTarget(2048, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter })
  mat: RawShaderMaterial
  constructor(waves: Record<string, IUniform>) {
    const { uEdge: _, ...rest } = waves
    this.mat = pass(`${wavesGLSL} void main(){ float r, e = swashAt(${EDGE.x0}. + vUv.x*${EDGE.w}., r); o = vec4(e, r, 0., 1.); }`, rest)
    waves.uEdge.value = this.rt.texture
  }
  step(gl: WebGLRenderer) {
    draw(gl, this.mat, this.rt)
  }
  dispose() {
    this.rt.dispose()
    this.mat.dispose()
  }
}

// Area covered by the foam map, in metres.
export const FOAM = { x0: -6, z0: -40, w: 116, h: 50 }
export const foamGLSL = /* glsl */ `
uniform sampler2D uFoam, uDrift;
vec2 foamUv(vec2 xz){ return (xz-vec2(${FOAM.x0}., ${FOAM.z0}.))/vec2(${FOAM.w}., ${FOAM.h}.); }
vec4 foamAt(vec2 xz){ vec2 u = foamUv(xz);
  vec2 e = smoothstep(vec2(0.), vec2(.05), u)*smoothstep(vec2(1.), vec2(.95), u); float k = e.x*e.y;
  return texture2D(uFoam, u)*vec4(k, k, 1., k); }
/** How far the water under this point has carried its foam: the lace is drawn there, so it stretches. */
vec2 driftAt(vec2 xz){ return texture2D(uDrift, clamp(foamUv(xz), 0., 1.)).xy; }
/** Foam as torn lace. cover 1 is a sheet with pinholes, .5 a net, .2 broken threads. */
float laceAt(vec2 m, float cover, float soft){
  vec4 a = texture2D(uNoise, m*.105), b = texture2D(uNoise, m.yx*.31+.37);
  float h = a.r*.66 + b.r*.34 + (a.g-.5)*.22, t = 1.02 - cover*.92;
  return smoothstep(t, t + soft, h)*smoothstep(0., .08, cover); }
`

/**
 * The living foam. First texture: R fresh foam, G lace left behind, B wet sand, A air still trapped
 * in the water. Second: how far the foam has been carried. Each step moves everything with the
 * water, adds foam where waves break and lets the rest tear and dissolve.
 */
export class Foam {
  a: WebGLRenderTarget
  b: WebGLRenderTarget
  mat: RawShaderMaterial
  private dry = 0
  constructor(width: number, waves: Record<string, IUniform>, noise: IUniform) {
    const make = () =>
      new WebGLRenderTarget(width, Math.round((width * FOAM.h) / FOAM.w), {
        count: 2,
        type: HalfFloatType,
        depthBuffer: false,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        wrapS: ClampToEdgeWrapping,
        wrapT: ClampToEdgeWrapping,
      })
    this.a = make()
    this.b = make()
    this.mat = pass(
      /* glsl */ `
      ${wavesGLSL}
      uniform sampler2D uPrev, uPrevDrift, uNoise; uniform float uDt, uDry;
      void main(){
        vec2 size = vec2(${FOAM.w}., ${FOAM.h}.);
        vec2 p = vec2(${FOAM.x0}., ${FOAM.z0}.) + vUv*size;
        float D = -p.y, x = p.x;
        float th = phaseAt(x, D), n = floor(th+.5), Dc = crestD(n, x);
        float u = Dc - D;                       // metres ahead of the nearest crest
        float H = waveH(n, x, Dc), st = stageAt(n, x, Dc), c = crestC(D), L = max(.42, H*.80);
        float white = smoothstep(.66, .76, st);
        vec4 t1 = texture2D(uNoise, p*.07 + vec2(uTime*.012, 0.)), t2 = texture2D(uNoise, p*.23 - uTime*.01);

        // carried shoreward under the broken wave, drawn back out behind it, stirred everywhere
        float under = exp(-pow((u-.4*L)/(L*1.25), 2.));
        vec2 vel = vec2(t1.g-.5, t2.g-.5)*1.7*(.35+white);
        vel.y += under*white*.66*c - (1.-under)*.5*smoothstep(26., 2., D);
        vel.x += .18 - under*white*.7;
        vec2 edge = edgeAt(x); float inside = edge.x - p.y;
        if(p.y > -2.) vel.y = mix(vel.y, mix(-1.5, 2.6, smoothstep(.35, .8, edge.y)), smoothstep(-2., 0., p.y)*step(0., inside));
        vec2 back = vUv - vel*uDt/size;
        vec4 f = texture2D(uPrev, back); f.b = texture2D(uPrev, vUv).b; vec2 drift = texture2D(uPrevDrift, back).xy;
        drift = drift*exp(-uDt/9.) + vel*uDt;
        f.r *= exp(-uDt/1.5); f.g *= exp(-uDt/7.); f.a *= exp(-uDt/3.4);
        f.r = max(f.r - uDt*.05, 0.); f.g = max(f.g - uDt*.016, 0.);

        float clump = .35 + .9*t2.g + .5*(t1.g-.5);
        float strength = smoothstep(.08, .5, H);
        float bore = white*smoothstep(-1.5*L, .5*L, u)*smoothstep(1.75*L, 1.35*L, u)*strength;
        float slam = smoothstep(.69,.735,st)*smoothstep(.86,.76,st)*smoothstep(1., .35, abs(u-(1.35+.7*t1.g)*L)/(L*(.25+.4*t2.g)))*strength*clump;
        float add = max(bore*clump, slam);
        f.r = max(f.r, min(add, 1.)); f.g = max(f.g, f.r*.98); f.a = max(f.a, min(add*1.2, 1.));

        if(p.y > -4.){
          float rim = smoothstep(.7, .03, inside)*step(0., inside);
          f.g = max(f.g, rim*(.35+.55*edge.y)*clump*1.1);
          if(inside < 0.){ f.r *= exp(-uDt*4.); f.g *= exp(-uDt*1.4); f.a = 0.; }
        }
        f.b = max(f.b*exp(-uDry/32.), smoothstep(-.05, .12, inside));
        o = clamp(f, 0., 1.); o2 = vec4(drift, 0., 1.); }`,
      { ...waves, uPrev: { value: null }, uPrevDrift: { value: null }, uNoise: noise, uDt: { value: 0 }, uDry: { value: 0 } },
      2,
    )
  }
  get textures() {
    return this.a.textures
  }
  step(gl: WebGLRenderer, dt: number) {
    const u = this.mat.uniforms
    ;[u.uPrev.value, u.uPrevDrift.value] = this.a.textures
    u.uDt.value = dt
    // sand dries too slowly for the map's precision, so it dries in quarter-second steps
    this.dry += dt
    u.uDry.value = this.dry > 0.25 ? this.dry : 0
    if (this.dry > 0.25) this.dry = 0
    draw(gl, this.mat, this.b)
    ;[this.a, this.b] = [this.b, this.a]
  }
  dispose() {
    this.a.dispose()
    this.b.dispose()
    this.mat.dispose()
  }
}
