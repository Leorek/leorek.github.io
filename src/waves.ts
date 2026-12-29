// The wave system. Everything that touches water (sea mesh, foam, spray, sand) reads these same
// functions, so crests, splashes and run-up always agree. World: metres, sea towards -z, shore at 0.
import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three'

export const PERIOD = 5.4
const A = 0.83 // gravity * bed slope: crest speed is sqrt(A * (D + 4))
const S4 = Math.sqrt(4 / A)
const D0 = 60
export const KX = 0.03 // seconds of delay per metre to the right: the swell comes in at an angle
const C0 = Math.sqrt(A * (D0 + 4))
const TAU0 = 2 * (Math.sqrt((D0 + 4) / A) - S4)
export const HEROES = 5 // more than can ever be between the horizon and the shore at once
export const SWASH = 6.6 // seconds a tongue of water spends on the sand

const ROW = 12 // about a minute
const NEXT = 16 // waves the shaders know about at any moment
const dice = (n: number, k: number) => {
  const s = Math.sin(n * 127.1 + k * 311.7) * 43758.5453
  return s - Math.floor(s)
}
/**
 * How high wave n is and how far up the sand it runs, in metres. Nearly all are low. Once in every row
 * of twelve, never at the same place, a bigger one comes with a smaller one behind it; in some rows a
 * low wave also happens to run far enough to reach the writing.
 */
export function wave(n: number): [height: number, reach: number] {
  const row = Math.floor(n / ROW)
  const big = 3 + Math.floor(dice(row, 1) * 5)
  const i = n - row * ROW
  if (i === big) return [1.55 + 0.3 * dice(n, 1), 5.4]
  if (i === big + 1) return [0.95, 2.4]
  if (i === big - 5 || (i === big + 6 && dice(row, 2) < 0.5)) return [0.68, 5.5]
  return [0.4 + 0.24 * dice(n, 1), 1.0 + 0.8 * dice(n, 2)]
}
/** The waves around time t, for the shaders. */
export function fillWaves(out: Float32Array, t: number) {
  const first = Math.floor(t / PERIOD) - 4
  for (let n = first; n < first + NEXT; n++) out.set(wave(n), (((n % NEXT) + NEXT) % NEXT) * 2)
}

/** Seconds a crest needs to reach the shore from D metres out. */
export const travel = (D: number) =>
  D < D0 ? 2 * (Math.sqrt(Math.max(D + 4, 0) / A) - S4) : TAU0 + (D - D0) / C0
const untravel = (tau: number) =>
  tau < TAU0 ? A * Math.max(tau / 2 + S4, 0) ** 2 - 4 : D0 + (tau - TAU0) * C0
/** Distance from shore of crest n at lateral position x and wave time t. */
export const crestAt = (n: number, x: number, t: number) => untravel(n * PERIOD - t + KX * x)

export const PHASE_SPAN = Math.ceil((travel(150) + KX * 240) / PERIOD) + 1

export function halfTexture(data: Uint16Array<ArrayBuffer>, w: number, h: number) {
  const t = new DataTexture(data, w, h, RGBAFormat, HalfFloatType)
  t.minFilter = t.magFilter = LinearFilter
  t.wrapS = t.wrapT = ClampToEdgeWrapping
  t.needsUpdate = true
  return t
}

// Hand-drawn cross sections of a breaking wave: up the back, over the crest, out to the tip of the
// lip (the middle point), back under it and down the face. x in wave lengths ahead of the crest,
// y in wave heights. The shader blends from one drawing to the next.
type Key = { at: number; x: number[]; y: number[] }
const KEYS: Key[] = [
  { at: 0, x: [-4.6, -3.2, -2.1, -1.2, -0.5, 0, 0.22, 0.42, 0.6, 0.8, 1, 1.22, 1.5, 1.85, 2.3, 3, 4.4], y: [0, 0.07, 0.26, 0.6, 0.9, 1, 0.985, 0.94, 0.875, 0.79, 0.69, 0.57, 0.43, 0.28, 0.14, 0.04, 0] },
  { at: 0.3, x: [-4.4, -3, -1.95, -1.1, -0.45, 0, 0.13, 0.23, 0.31, 0.38, 0.45, 0.53, 0.65, 0.86, 1.22, 2, 3.6], y: [0, 0.08, 0.28, 0.62, 0.92, 1.03, 1.03, 1, 0.94, 0.86, 0.75, 0.61, 0.44, 0.26, 0.1, 0, -0.04] },
  { at: 0.42, x: [-4.3, -2.9, -1.85, -1, -0.38, 0.06, 0.28, 0.48, 0.63, 0.54, 0.44, 0.38, 0.41, 0.58, 0.96, 1.8, 3.4], y: [0, 0.08, 0.28, 0.6, 0.9, 1.05, 1.08, 1.05, 0.95, 0.93, 0.85, 0.69, 0.47, 0.25, 0.07, -0.03, -0.06] },
  { at: 0.52, x: [-4.3, -2.8, -1.8, -0.95, -0.3, 0.16, 0.5, 0.86, 1.12, 0.93, 0.68, 0.45, 0.36, 0.47, 0.87, 1.7, 3.3], y: [0, 0.08, 0.28, 0.58, 0.88, 1.04, 1.09, 1.0, 0.76, 0.87, 0.92, 0.78, 0.5, 0.23, 0.04, -0.04, -0.06] },
  { at: 0.62, x: [-4.3, -2.8, -1.75, -0.9, -0.22, 0.26, 0.7, 1.16, 1.5, 1.24, 0.9, 0.56, 0.37, 0.41, 0.78, 1.65, 3.2], y: [0, 0.08, 0.28, 0.56, 0.85, 1.0, 1.02, 0.83, 0.36, 0.63, 0.82, 0.8, 0.54, 0.22, 0.03, -0.04, -0.05] },
  { at: 0.72, x: [-4.3, -2.8, -1.7, -0.8, -0.1, 0.42, 0.9, 1.4, 1.74, 1.52, 1.18, 0.78, 0.5, 0.52, 0.86, 1.75, 3.2], y: [0, 0.08, 0.27, 0.53, 0.79, 0.9, 0.89, 0.62, -0.02, 0.36, 0.63, 0.7, 0.5, 0.2, 0.03, -0.03, -0.03] },
  { at: 0.84, x: [-4.6, -3.4, -2.3, -1.3, -0.4, 0.3, 0.68, 1, 1.26, 1.42, 1.54, 1.65, 1.76, 1.88, 2.06, 2.4, 3.3], y: [0, 0.1, 0.23, 0.37, 0.51, 0.59, 0.6, 0.57, 0.5, 0.42, 0.34, 0.26, 0.18, 0.1, 0.04, 0, 0] },
  { at: 1, x: [-4.6, -3.4, -2.3, -1.3, -0.4, 0.3, 0.68, 0.98, 1.2, 1.36, 1.49, 1.6, 1.7, 1.81, 1.98, 2.35, 3.3], y: [0, 0.07, 0.16, 0.26, 0.35, 0.4, 0.41, 0.39, 0.34, 0.29, 0.23, 0.17, 0.11, 0.06, 0.02, 0, 0] },
]

const spline = (v: number[], t: number) => {
  const f = Math.min(Math.max(t, 0), 1) * (v.length - 1)
  const i = Math.min(Math.floor(f), v.length - 2)
  const u = f - i
  const [a, b, c, d] = [v[Math.max(i - 1, 0)], v[i], v[i + 1], v[Math.min(i + 2, v.length - 1)]]
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
}

const TALL = 1.28 // height over length of a typical wave
/** RG: the drawing. B: distance along the surface from the front end. A: thickness of the water there. */
export function makeProfiles() {
  const W = 192
  const H = 96
  const data = new Uint16Array(W * H * 4)
  for (let j = 0; j < H; j++) {
    const st = j / (H - 1)
    let k = 0
    while (k < KEYS.length - 2 && st > KEYS[k + 1].at) k++
    const m = (st - KEYS[k].at) / (KEYS[k + 1].at - KEYS[k].at)
    const at = (key: 'x' | 'y', q: number) => spline(KEYS[k][key], q) * (1 - m) + spline(KEYS[k + 1][key], q) * m
    const xs = Array.from({ length: W }, (_, i) => at('x', i / (W - 1)))
    const ys = Array.from({ length: W }, (_, i) => at('y', i / (W - 1)))
    let arc = 0
    for (let i = W - 1; i >= 0; i--) {
      if (i < W - 1) arc += Math.hypot(xs[i] - xs[i + 1], (ys[i] - ys[i + 1]) * TALL)
      let thick = 9
      const [from, to] = i < W / 2 ? [W / 2, W] : [0, W / 2]
      for (let o = from; o < to; o++) thick = Math.min(thick, Math.hypot(xs[i] - xs[o], (ys[i] - ys[o]) * TALL))
      data.set([xs[i], ys[i], arc, thick].map(DataUtils.toHalfFloat), (j * W + i) * 4)
    }
  }
  return halfTexture(data, W, H)
}

// Strip of sand and shallows covered by the run-up table (see Swash in sim.ts).
export const EDGE = { x0: -8, w: 128 }
const f = (n: number) => n.toFixed(5)

// The shoal is slightly deeper to the right. Use the same landing line
// for the moving cross section, splash, camera impulse and sound.
const LAND = { base: 1.1, slope: 1.56, centre: 15, skew: 0.245, limit: 2.45 }
export const landing = (size: number, x: number) =>
  LAND.base + size * LAND.slope + Math.min(LAND.limit, Math.max(-LAND.limit, (LAND.centre - x) * LAND.skew))
const LIFT = 3.9
const LIMIT = 4.65
export const boost = (base: number) => Math.min(LIFT, LIMIT - base)

// As the crest collapses its run-up fans out towards the near beach.
// The foam, the writing and the sound all use this same footprint.
const FAN = 0.21
const RUN = 9
const CAP = 7.4
export function runUp(h: { y: number; z: number; w: number }, x: number) {
  const offset = ((x - h.y) / h.w) * (x < h.y ? FAN : 1)
  return Math.min(CAP, RUN * h.z * Math.exp(-offset * offset))
}

export const wavesGLSL = /* glsl */ `
uniform float uTime, uDraw;
uniform vec4 uHero[${HEROES}]; // crest number, x, strength, spread
uniform vec2 uWaves[${NEXT}]; // height and reach of the waves around now
uniform sampler2D uProfile, uEdge;
const float P = ${f(PERIOD)}, KX = ${f(KX)}, WA = ${f(A)}, S4 = ${f(S4)}, C0 = ${f(C0)}, TAU0 = ${f(TAU0)};

float h11(float p){ p = fract(p * .1031); p *= p + 33.33; return fract(p * (p + p)); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), u = fract(p); u = u*u*(3.-2.*u);
  return mix(mix(h21(i), h21(i+vec2(1,0)), u.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), u.x), u.y); }

float travel(float D){ return D < ${f(D0)} ? 2.*(sqrt(max(D+4.,0.)/WA) - S4) : TAU0 + (D-${f(D0)})/C0; }
float untravel(float tau){ return tau < TAU0 ? WA*pow(max(tau*.5+S4, 0.), 2.) - 4. : ${f(D0)} + (tau-TAU0)*C0; }
float crestD(float n, float x){ return untravel(n*P - uTime + KX*x); }
float crestC(float D){ return min(sqrt(WA*max(D+4., .2)), C0); }
/** Continuous wave number at a place: integers are crests, and it grows with time. */
float phaseAt(float x, float D){ return (uTime + travel(D) - KX*x)/P; }

float heroAt(float n, float x){ float a = 0.;
  for(int i=0;i<${HEROES};i++){ float k = (x-uHero[i].y)/uHero[i].w; a += uHero[i].z*exp(-k*k)*step(abs(n-uHero[i].x), .5); } return a; }
vec2 waveOf(float n){ return uWaves[int(mod(n + .5, ${f(NEXT)}))]; }
// A swell is broad offshore. As it shoals the energy gathers around
// the place on the beach the visitor pressed.
float sizeAt(float n, float x){
  float base = waveOf(n).x;
  float focus = smoothstep(21.,56.,crestD(n,x));
  return base + heroAt(n,x*(1.-.65*focus))*min(${f(LIFT)},${f(LIMIT)}-base); }
float waveM(float n, float x){
  float base = waveOf(n).x, m = sizeAt(n,x);
  float lump = .66 + .42*vn(vec2(x*.075 + n*5.7, n*1.9)) + .22*vn(vec2(x*.34 + n*3.1, n));
  return base*lump + (m-base)*(1.+.12*(vn(vec2(x*.18+n*4.,n))-.5)); }
float landing(float m,float x){
  return ${f(LAND.base)} + m*${f(LAND.slope)} + clamp((${f(LAND.centre)}-x)*${f(LAND.skew)},-${f(LAND.limit)},${f(LAND.limit)}); }
/** Small waves do everything over a shorter distance. */
float scaleOf(float m){ return clamp(m/3.4, .2, 1.5); }
// Short chop can change the crest height but cannot make the whole
// lip land several metres early. One front peels down the line.
float breakD(float n, float x){
  float m = sizeAt(n,x);
  float power = smoothstep(.96,1.54,m);
  float shoreBreak = 1.1 + 2.9*pow(waveM(n, x), .92)*(.42 + 1.1*vn(vec2(x*.07 + n*9.1, n*3.3)));
  return mix(shoreBreak,landing(m,x)+5.4*scaleOf(m),power); }
float breakScale(float n,float x){
  float m = sizeAt(n,x);
  return scaleOf(mix(waveM(n,x),m,smoothstep(.96,1.54,m))); }
/** 0 swell, .3 steep, .42 pitching, .52 thrown, .62 falling, .72 landing, .84 broken, 1 white water. */
float stageAt(float n, float x, float D){
  float s = (breakD(n,x) - D)/breakScale(n,x);
  return s < -5. ? .3*smoothstep(-24., -5., s) : s < -1. ? mix(.3,.42,(s+5.)/4.) : s < 1.4 ? mix(.42,.52,(s+1.)/2.4) :
    s < 3.6 ? mix(.52,.62,(s-1.4)/2.2) : s < 5.4 ? mix(.62,.72,(s-3.6)/1.8) : s < 8.4 ? mix(.72,.84,(s-5.4)/3.) : min(1., .84+(s-8.4)*.014); }
float waveH(float n, float x, float D){
  float m = waveM(n,x), sc = breakScale(n,x), hero = clamp((sizeAt(n,x)-waveOf(n).x)/${f(LIFT)},0.,1.);
  float grow = mix(mix(.42, 1., smoothstep(60., 9., D)), 1., hero*.86);
  float past = smoothstep(breakD(n,x)-5.*sc, -1., D);
  return m*grow*mix(1., .22, pow(past, .8))*smoothstep(-.8, .6 + sc*2., D); }

// Offsets in local wavelengths and heights. Drops start on the same
// arc as the mesh. The tip accelerates downwards after leaving the crest.
vec2 pitchAt(float st){
  float outwards = smoothstep(.28,.54,st)*(1.-smoothstep(.70,.82,st));
  float high = .076*(1.-smoothstep(.57,.72,st));
  high += .11*smoothstep(.43,.58,st)*(1.-smoothstep(.59,.72,st));
  return outwards*vec2(.86,high); }

float sandY(vec2 xz){
  float D = -xz.y;
  return (D > 0. ? max(-.085*D, -5.) : .055*min(-D, 14.) + .14*clamp(-D-14., 0., 16.)) + .035*vn(xz*vec2(.35,.8))*smoothstep(-1.,2.,xz.y); }

float runUp(float n,float x){
  float r = waveOf(n).y;
  for(int i=0;i<${HEROES};i++){
    vec4 h = uHero[i];
    float k = (x-h.y)/h.w*(x<h.y ? ${f(FAN)} : 1.);
    r = max(r,min(${f(CAP)},${f(RUN)}*h.z*exp(-k*k))*step(abs(n-h.x),.5));
  }
  return r; }

/** Where the last tongues of water reach on the sand (as z), and how fresh they are. */
float swashAt(float x, out float rush){
  float th = phaseAt(x, 0.), n0 = floor(th), e = -3.; rush = 0.;
  for(int i=0;i<3;i++){ float n = n0-float(i), a = (th-n)*P/${f(SWASH)}; if(a < 1.){
    float R = runUp(n,x)*(.80 + .24*vn(vec2(x*.21+n*4., n)) + .14*vn(vec2(x*.8, n*2.7+uTime*.12)) + .05*vn(vec2(x*2.9, n+uTime*.2)));
    float k = pow(a, .62); float z = R*4.*k*(1.-k) - .5; if(z > e){ e = z; rush = 1.-a; } } }
  return e - uDraw*(1.-smoothstep(20.,64.,x))*smoothstep(-2.,.18,e); }
/** The same, from the table. x: edge as z, y: freshness. */
vec2 edgeAt(float x){ return texture2D(uEdge, vec2((x - ${f(EDGE.x0)})/${f(EDGE.w)}, .5)).xy; }
`

/** Position on the sea surface for a mesh point pinned to crest n. */
export const seaPointGLSL = /* glsl */ `
struct Sea { vec3 p; float H, stage, q, D, from, thick, arc; };
Sea seaPoint(float x, float n, float side, float k){
  // side 0: on the drawn profile, k in [0,1]. side -1 / 1: flat water behind / ahead of it.
  Sea s; float Dc = crestD(n, x);
  s.stage = stageAt(n, x, Dc); s.H = waveH(n, x, Dc);
  float ahead = max(Dc - crestD(n-1., x), .01)*.5, behind = max(crestD(n+1., x) - Dc, .01)*.5;
  float L = max(.42, s.H*.80);
  float LF = min(L, ahead*.95/3.6), LB = min(L*1.1, behind*.95/4.6);
  float kk = side > .5 ? .997 : side < -.5 ? .003 : mix(.003,.997,k);
  vec4 a = texture2D(uProfile, vec2(kk, s.stage));
  float end = texture2D(uProfile, vec2(.997, s.stage)).x*LF;
  float u = a.x*(a.x > 0. ? LF : LB), y = a.y*s.H; s.q = k;
  if(side > .5){ u = mix(end, ahead, k); y *= 1.-k; s.q = 1.; }
  if(side < -.5){ u = mix(u, -behind, k); y = 0.; s.q = 0.; }
  float heavy = smoothstep(.97,1.65,s.H)*step(abs(side),.5);
  vec2 pitch = heavy*pitchAt(s.stage);
  // Hollow out the wall, scoop a trough in front and pitch the root
  // forward. The same displacement on both sides preserves lip thickness.
  float scoop = smoothstep(.52,.68,k)*(1.-smoothstep(.71,.91,k));
  float throwLip = smoothstep(.26,.43,k)*(1.-smoothstep(.48,.64,k));
  u += pitch.x*LF*(throwLip-.54*scoop);
  y += pitch.y*s.H*throwLip;
  y -= heavy*(1.-smoothstep(.59,.77,s.stage))*min(.36,s.H*.10)*smoothstep(.68,.84,k)*(1.-smoothstep(.84,.99,k));
  s.D = Dc - u; s.thick = a.a*LF; s.arc = a.b*LF;
  // Water climbs the face: a point on it holds the water that lay this far out before the wave came.
  s.from = side == 0. ? mix(s.D, Dc - end + a.b*LF, smoothstep(.20, .42, k)) : s.D;
  float z = -s.D;
  // broken water boils: ragged tongues at the front, never round heaps
  float white = smoothstep(.70,.86,s.stage)*smoothstep(.12,.34,s.q)*smoothstep(1.,.86,s.q)*step(abs(side),.5);
  float big = smoothstep(.9, 2.6, s.H);
  if(white>0.){
    float t1 = mix(vn(vec2(x*1.7 + n*3., s.q*5. - uTime*1.6)), vn(vec2(x*.55 + n*3., s.q*5. - uTime*1.1)), big);
    float t2 = mix(vn(vec2(x*4.9 + n*7., s.q*11. - uTime*3.)), vn(vec2(x*1.7 + n*7., s.q*11. - uTime*2.1)), big);
    float t3 = abs(vn(vec2(x*mix(9., 3.7, step(.5,big)), s.q*17. - uTime*3.))*2.-1.);
    float boil = (t1-.5)*.55 + (t2-.5)*.50 + (.5-t3)*.18, amp = min(s.H, 2.6)*mix(1., .7, smoothstep(.84, 1., s.stage));
    y += white*boil*amp*.42; z += white*(boil*.55 + (vn(vec2(x*.3+n*5., uTime*.4))-.5)*.9)*amp*.6;
  }
  // the thrown lip is never quite straight either
  float tip = smoothstep(.36,.5,s.q)*smoothstep(.66,.5,s.q)*smoothstep(.4,.6,s.stage)*(1.-white);
  if(tip>0.){
    float r1 = mix(vn(vec2(x*2.3+n*3., n)), vn(vec2(x*.7+n*3., n)), big)-.5;
    float r2 = mix(vn(vec2(x*6.+n*5., uTime*.6)), vn(vec2(x*2.1+n*5., uTime*.5)), big)-.5;
    float feather = smoothstep(.45,.53,s.stage)*(1.-smoothstep(.70,.78,s.stage));
    float variation = vn(vec2(x*.31+n*5.,uTime*.22))-.5;
    z += tip*L*mix(r1*.42+r2*.22,variation*.21+r1*.064,heavy);
    y += tip*s.H*mix(r2*.16+r1*.10,feather*(variation*.21+r1*.088+r2*.055),heavy);
  }
  // A low oblique swell travels across the smooth face.
  float skin = heavy*smoothstep(.19,.42,k)*(1.-smoothstep(.85,.96,k))*(1.-white);
  if(skin>0.) z += skin*L*.068*(vn(vec2(x*.33+n,k*3.7+uTime*.41))-.5);
  // open water keeps a chop
  float chop = vn(vec2(x*.35+uTime*.5, z*.45)) + .5*vn(vec2(x*.9-uTime*.6, z*1.1));
  y += (chop-.75)*.13*smoothstep(3., 22., s.D)*(1.-smoothstep(.25,.4,s.stage)*smoothstep(.3,.45,s.q)*.85);
  s.p = vec3(x, y + .03, z); return s; }
`
