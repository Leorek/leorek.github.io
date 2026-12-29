import { BackSide, Data3DTexture, LinearFilter, Mesh, RedFormat, RepeatWrapping, ShaderMaterial, SphereGeometry, type IUniform } from 'three'
import { commonGLSL } from './glsl'

// A small seamless volume of smooth noise. One filtered lookup instead of
// eight corner hashes per octave, shared by the main view and the mirror.
function makeVolume() {
  const size = 48
  const data = new Uint8Array(size ** 3)
  let seed = 1347
  for (const cells of [3, 6, 12, 24]) {
    const grid = new Float32Array(cells ** 3)
    for (let i = 0; i < grid.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      grid[i] = (seed / 4294967296) * (396 / cells)
    }
    const axis = Array.from({ length: size }, (_, i) => {
      const x = (i * cells) / size
      const a = Math.floor(x)
      const t = x - a
      return { a, b: (a + 1) % cells, t: t * t * (3 - 2 * t) }
    })
    let index = 0
    // Interpolate z, then y, once per row.
    const row = new Float32Array(cells)
    for (const z of axis) {
      for (const y of axis) {
        for (let i = 0; i < cells; i++) {
          const a = i + cells * y.a, b = i + cells * y.b
          const lo = z.a * cells * cells, hi = z.b * cells * cells
          row[i] =
            (grid[a + lo] * (1 - y.t) + grid[b + lo] * y.t) * (1 - z.t) +
            (grid[a + hi] * (1 - y.t) + grid[b + hi] * y.t) * z.t
        }
        for (const x of axis) data[index++] += row[x.a] * (1 - x.t) + row[x.b] * x.t
      }
    }
  }
  const field = new Data3DTexture(data, size, size, size)
  field.format = RedFormat
  field.wrapS = field.wrapT = field.wrapR = RepeatWrapping
  field.minFilter = field.magFilter = LinearFilter
  field.needsUpdate = true
  return field
}

let volume: Data3DTexture | undefined
export const cloudUniforms = (u: Record<string, IUniform>) => ({
  ...u,
  uVapour: { value: (volume ??= makeVolume()) },
  uCloudNight: u.uNight,
  uCloudBeam: u.uKeyBeam,
})

const low = new URLSearchParams(location.search).has('low') || matchMedia('(pointer: coarse)').matches || innerWidth < 800
export const cloudGLSL = /* glsl */ `
uniform highp sampler3D uVapour;
uniform vec3 uKey;
uniform float uCloudNight, uCloudBeam, uLit;

float heaped(vec3 p){
  return texture(uVapour,p).r + .34*(texture(uVapour,p.yzx*2.85+.2).r-.5);
}

// Premultiplied layers, from high cirrus to the low line on the horizon
// and finally a shallow volume of sunlit fair-weather cumulus.
vec4 clouds(vec3 ray){
  float y = ray.y;
  if(y <= 0.) return vec4(0.);
  float a = atan(ray.x,-ray.z);
  float night = uCloudNight, t = uClock - 95.;
  float intoLight = max(0.,dot(ray,uKey));
  float glare = pow(intoLight,7.)*uCloudBeam;
  float fire = (1.-smoothstep(.028,.24,abs(uKey.y)))*(1.-night)*uCloudBeam;
  vec3 sun = c_sun*uCloudBeam;
  vec3 gold = mix(c_cloud, sun+.35*c_sand+.18*c_foam, fire*.86);
  vec3 top = gold + sun*(.075+.23*glare)*(1.-.78*night);
  vec3 base = mix(c_cloudShade, c_skyMid, .14)*.83;
  // Light from the town reaches the undersides of low clouds.
  base += c_sand.rrb*vec3(.54,.24,.055)*uLit*smoothstep(1.05,1.56,a)*(1.-smoothstep(.04,.28,y));
  vec4 sky = vec4(0.);
  if(y>.06){
    vec2 p = vec2(a-.00054*t,y-.039*sin(4.6*a-.001*t));
    float sweep = brush(p*vec2(.97,2.25)+.69).g;
    float fibres = brush(p*vec2(.73,.81)+vec2(.03,.017*sweep)).b;
    float veil = smoothstep(.47,.79,sweep+.31*(fibres-.5))*smoothstep(.06,.22,y);
    float w = veil*(.15+.22*fibres)*(1.-.39*night);
    sky = vec4(mix(c_cloud,top,.62)*w,w);
  }
  if(y<.109){
    vec2 p = vec2(a-.00031*t,y*1.6);
    float billow = brush(p*3.1+vec2(.016,.0009*t)).g;
    float m = brush(p*1.41+vec2(.67,.35)).g+.41*(billow-.5);
    float edge = m-.29-y*5.91;
    float amount = smoothstep(-.054,.1,edge)*smoothstep(.001,.036,y)*.86*(1.-smoothstep(.069,.108,y));
    vec3 tint = mix(base,top,.88-.74*smoothstep(-.02,.21,edge));
    sky = mix(sky,vec4(mix(tint,c_skyLow,.20),1.),amount);
  }
  if(y<.036 || y>.29) return sky;

  // Horizontal convergence and different bases for the offshore and
  // inland groups. Slowly shearing the volume lets new heads well up.
  float x = a-.00096*t;
  float land = smoothstep(.89,1.36,a);
  float floorY = .079+.036*land+.009*sin(13.*x+.8)+.026*(1.-smoothstep(.0,.132,abs(a-1.279)));
  float gap = smoothstep(.04,.21,abs(a-1.005-.067*sin(t*.007)));
  float height = (.081+.022*land+.021*cos(25.*x))*(.90+.17*(1.-uDay));
  vec2 uv = vec2(x,y-floorY);
  vec2 torn = brush(uv*5.31+vec2(.00087*t,.64)).gb-.5;
  float h = (uv.y+.012*torn.x)/height;
  if(h < -.38 || h>1.55) return sky;
  vec3 L = vec3(dot(vec2(-ray.z,ray.x),uKey.xz),uKey.y,dot(ray,uKey));
  vec3 pos = vec3(x*3.23+.039*h,uv.y*3.79-.0017*t,.00163*t)+vec3(torn.x*.045,torn.y*.021,0.);
  float cover = .412+.362*(1.-gap)+.074*night;
  float skirt = smoothstep(-.32,.08,h);
  float cutoff = cover+.269*h*h+.32*(1.-skirt);
  float rim = .14+.38*glare+.43*fire;
  vec4 bank = vec4(0.);
  #ifdef CLOUD_MIRROR
    const int steps = 3;
  #else
    const int steps = ${low ? 4 : 7};
  #endif
  for(int i=0;i<steps;i++){
    float z = (float(i)+.5)/float(steps)-.5;
    vec3 p = pos + vec3(.022*h*z,z*.068,z*.61);
    float edge = cutoff+.83*z*z;
    float mass = heaped(p)+.053*torn.x;
    float density = smoothstep(-.047,.082,mass-edge);
    float opacity = density*skirt*(3.28/float(steps));
    float shade = texture(uVapour,p+L*.139).r-edge-.24*h*L.y-.35*z*L.z;
    float lit = smoothstep(-.11,.20,(mass-edge-shade)*uCloudBeam+.207*h-.118);
    float silver = (1.-smoothstep(.0,.15,mass-edge))*(.31+.69*lit);
    vec3 colour = mix(base,top,.025+.92*lit) + sun*silver*rim*(1.-.7*night);
    bank += vec4(colour,1.)*min(.92,opacity)*(1.-bank.a);
  }
  bank *= (.97-.37*night)*smoothstep(.036,.054,y)*(1.-smoothstep(.185,.235,y)*smoothstep(1.15,1.35,a))*(1.-smoothstep(.247,.29,y)); // and none behind the links
  return sky*(1.-bank.a)+bank;
}
`

// The mirror is a separate camera layer. Water and wet sand already
// blur this premultiplied target with the same ripples as the skyline.
export function cloudMirror(uniforms: Record<string, IUniform>) {
  const mesh = new Mesh(
    new SphereGeometry(4000, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new ShaderMaterial({
      uniforms: cloudUniforms(uniforms),
      side: BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=p.xyww; }`,
      fragmentShader: /* glsl */ `
      ${commonGLSL}
      uniform float uClock;
      varying vec3 vD;
      #define CLOUD_MIRROR
      ${cloudGLSL}
      void main(){ gl_FragColor=clouds(normalize(vD))*.38; }`,
    }),
  )
  mesh.layers.set(1)
  mesh.frustumCulled = false
  mesh.renderOrder = -2
  return mesh
}
