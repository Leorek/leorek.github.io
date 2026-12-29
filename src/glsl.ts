import { paletteGLSL } from './palette'

/** Height of the plane the water and wet sand mirror in. */
export const MIRROR_Y = 0.12

/** Fragment helpers shared by every material: brush noise, sky, haze, reflections. */
export const commonGLSL = /* glsl */ `
precision highp float;
${paletteGLSL}
uniform sampler2D uNoise, uMirror;
uniform mat4 uMirrorM;

uniform float uCity; // how many of the town's lights are on

// The sky without clouds: used for haze and reflections too. It is not the same all round: warm and bright where the sun
// is, or went down, and cooler across from it.
vec3 skyGrad(vec3 d){
  float y = max(d.y, 0.); vec2 to = normalize(uSol.xz+1e-5), at = normalize(d.xz+1e-5);
  float side = dot(at, to)*.5+.5, low = uGlow*smoothstep(.0, .5, uDay); // low: 1 while a low sun paints the sky
  vec3 rim = mix(c_skyFar, c_skyLow, mix(.75, smoothstep(.10, .92, side), low));
  vec3 mid = mix(c_skyMid, mix(mix(c_skyMid, c_skyTop, .5), c_skyMid, smoothstep(.2,.9,side)), low);
  vec3 c = mix(rim, mid, smoothstep(0., mix(.20, mix(.15,.34,side*side), low), y));
  c = mix(c, c_skyTop, smoothstep(.12, .62, y));
  // the glow, standing on the horizon over the place of the sun
  float turn = 1.-side; // 0 straight above it
  c = mix(c, c_sun*mix(1.12, 1.25, uDay), low*min(.80*exp(-turn*13. - y*6.) + .30*exp(-turn*3.4 - y*4.), .9));
  float s = max(dot(d, uSol), 0.);
  c += c_sun*uGlow*smoothstep(-.02, .04, uSol.y)*(pow(s, 9.)*.05 + pow(s, 70.)*.28);
  c += vec3(.55,.68,1.)*uMoon*uNight*(pow(max(dot(d, uLuna), 0.), 9.)*.05 + pow(max(dot(d, uLuna), 0.), 70.)*.14);
  return c; }

/** The lit front of the town, as wet sand and water see it. */
vec3 cityIn(vec3 r){ vec2 at = normalize(r.xz+1e-5); return vec3(1.,.56,.26)*uCity*.55*smoothstep(.80, .99, dot(at, vec2(.985,-.17)))*exp(-max(r.y,0.)*11.); }

// The blocks along the promenade stand between the beach and the evening sun. The row runs on behind the visitor, as it
// does there. 1 in the sun, 0 in their shadow.
float sunlit(vec3 p){
  vec2 to = uSol.xz; float len = max(length(to), 1e-4), rise = uSol.y/len; to /= len;
  if(rise > .75 || uBeam < .001) return 1.;
  float from = 0., d = 0., last = p.z - 76. + 270.*smoothstep(140., 600., p.x);
  for(int i=0;i<9;i++){ d = 12.*pow(1.62, float(i)); vec2 q = p.xz + to*d; float over = q.y - 76. + 270.*smoothstep(140., 600., q.x);
    if(over > 0.){ d = mix(from, d, -last/(over-last)); break; } from = d; last = over; d = 0.; }
  if(d == 0. || last > 0.) return 1.;
  float x = (p.x + to.x*d)/31., cell = floor(x), k = fract(sin(cell*127.1)*43758.5453), wide = .74 + .2*fract(k*7.3);
  float soft = .012 + d*.00006, edge = abs(fract(x)-.5)*2.;
  float roof = mix(6., 20. + 23.*k, smoothstep(wide+soft*3., wide-soft*3., edge));
  return smoothstep(-soft, soft, rise - (roof-p.y)/d); }

vec3 haze(vec3 c, vec3 dir, float dist){
  float k = 1.-exp(-dist*mix(.0021, .0032, uDay));
  return mix(c, skyGrad(normalize(vec3(dir.x, .02, dir.z))), k*.92); }

// The wave standing in the wet sand: smeared downwards and broken up, the way wet reflections are painted.
vec4 mirrorAt(vec3 p, vec2 bend, float smear){
  vec4 q = uMirrorM*vec4(p.x, ${MIRROR_Y}, p.z, 1.); vec2 u = q.xy/q.w*.5+.5 + bend; vec4 s = vec4(0.);
  for(int i=0;i<6;i++){ float k = float(i)/5.-.35; vec3 b = texture2D(uNoise, vec2(p.x*.06+k*.9, p.z*.41+k*2.1)).rgb;
    s += texture2D(uMirror, u + vec2((b.g-.5)*.05, k + (b.b-.5)*.7)*smear); }
  return s/6.; }

vec3 brush(vec2 p){ return texture2D(uNoise, p).rgb; }
`
