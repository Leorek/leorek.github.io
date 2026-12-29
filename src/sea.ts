import { BufferAttribute, BufferGeometry, DoubleSide, PlaneGeometry, ShaderMaterial, type IUniform } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { commonGLSL } from './glsl'
import { foamGLSL } from './sim'
import { PHASE_SPAN, seaPointGLSL, wavesGLSL } from './waves'

/** Rows are pinned to wave phase and bunch up around each crest, so lips stay smooth as they move. */
export function seaGeometry(cols: number, profileRows: number, flatRows: number) {
  const rows: [number, number][] = []
  for (let i = 0; i <= flatRows; i++) rows.push([-1, 1.04 - (1.04 * i) / flatRows])
  for (let i = 1; i < profileRows; i++) {
    const t = i / profileRows
    rows.push([0, t - 0.055 * Math.sin((t - 0.5) * 2 * Math.PI)]) // more rows towards the lip
  }
  for (let i = 0; i <= flatRows; i++) rows.push([1, (1.04 * i) / flatRows])
  const pos: number[] = []
  const idx: number[] = []
  for (let w = 0; w < PHASE_SPAN; w++) {
    const base = pos.length / 4
    rows.forEach(([side, k], r) => {
      for (let c = 0; c <= cols; c++) {
        pos.push(c / cols, w, side, k)
        if (c < cols && r < rows.length - 1) {
          const a = base + r * (cols + 1) + c
          idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2)
        }
      }
    })
  }
  const g = new BufferGeometry()
  g.setAttribute('aRow', new BufferAttribute(new Float32Array(pos), 4))
  g.setIndex(new BufferAttribute(new Uint32Array(idx), 1))
  return g
}

export const farSeaGeometry = () => {
  const g = new PlaneGeometry(9000, 6000)
  g.rotateX(-Math.PI / 2)
  g.translate(0, 0, -3000 - 146)
  // and the strip in front of the town, beyond the last wave
  const bay = new PlaneGeometry(3000, 146).rotateX(-Math.PI / 2).translate(1500 + 230, -0.12, -73)
  return mergeGeometries([g, bay])
}

const vary = /* glsl */ `varying vec3 vP, vN; varying vec4 vA, vB;`

/** kind 'mirror' is the same water drawn upside down for reflections, so it cannot reflect itself. */
export const seaMaterial = (uniforms: Record<string, IUniform>, kind: 'near' | 'far' | 'mirror') =>
  new ShaderMaterial({
    uniforms,
    side: DoubleSide,
    transparent: kind === 'near',
    defines: { [kind.toUpperCase()]: 1 },
    vertexShader: /* glsl */ `
    ${vary}
    ${wavesGLSL}
    ${seaPointGLSL}
    #ifndef FAR
      attribute vec4 aRow; uniform float uX;
    #endif
    void main(){
    #ifdef FAR
      vP = position; vN = vec3(0,1,0); vA = vec4(0); vB = vec4(-vP.z, -vP.z, 9., 0.);
    #else
      float n = floor((uTime - 2. - KX*(240.+uX))/P) + aRow.y;
      // the lens looks along the shore: columns crowd close by and thin out with distance
      float x = uX - 1. + 13.*aRow.x + 226.*pow(aRow.x, 3.4);
      float side = aRow.z, k = aRow.w;
      Sea s = seaPoint(x, n, side, k);
      float ek = side != 0. ? .06 : .010, ex = .03 + .3*aRow.x*aRow.x;
      vec3 a = seaPoint(x, n, side, max(k-ek, 0.)).p, b = seaPoint(x, n, side, min(k+ek, 1.05)).p;
      vec3 r = seaPoint(x+ex, n, side, k).p, l = seaPoint(x-ex, n, side, k).p;
      vec3 t = (b-a)*(side < -.5 ? -1. : 1.);
      vN = normalize(cross(t, r-l)+vec3(0,1e-5,0)); vP = s.p;
      vA = vec4(s.H, s.stage, s.q, s.arc); vB = vec4(s.D, s.from, s.thick, mod(n, 64.));
    #endif
      gl_Position = projectionMatrix*viewMatrix*vec4(vP, 1.); }`,
    fragmentShader: /* glsl */ `
    ${commonGLSL}
    ${wavesGLSL}
    ${foamGLSL}
    ${vary}
    void main(){
      vec3 V = cameraPosition - vP; float dist = length(V); V /= dist;
      vec2 xz = vP.xz; vec3 n = normalize(vN);
      bool inner = !gl_FrontFacing; if(dot(n, V) < 0.) n = -n;
      float H = vA.x, st = vA.y, q = vA.z, arc = vA.w, D = vB.x, from = vB.y, thick = vB.z, id = vB.w, t = uTime;
    #ifdef MIRROR
      if(vP.y < .16) discard;
    #endif
      float near = smoothstep(60., 8., dist), up = vP.y/max(H, .25), big = smoothstep(.9, 2.6, H);
      float tall = smoothstep(.22, .55, H);
      float face = smoothstep(.29, .43, q)*smoothstep(.97, .84, q)*tall;   // lip, hollow and wall, seen from the beach
      float white = smoothstep(.69, .80, st)*tall*step(.001, q)*step(q, .999);
      vec2 m = vec2(vP.x, -from);                                          // the water that is here now
      vec2 drift = driftAt(m);

      // ---- ripples: long soft strokes, finer close by
      vec3 b1 = brush(xz*vec2(.06,.10) + vec2(t*.010, t*.016)), b2 = brush(xz*vec2(.20,.35) + vec2(-t*.018, t*.03)), b3 = brush(xz.yx*vec2(.71,.46) + t*.035);
      float calm = 1. - .75*face;
      n = normalize(n + vec3(b1.g-.5 + (b2.g-.5)*.9 + (b3.g-.5)*.5*near, 0., (b1.b-.5)*.7 + (b2.b-.5)*.8 + (b3.b-.5)*.4*near)*mix(.13, .24, near)*calm);
    #ifdef FAR
      n = normalize(n + vec3(0,0,sin(phaseAt(xz.x, D)*6.2832)*.09));
    #endif

      // ---- body of the water
      float bed = sandY(xz), dp = vP.y - bed;
      float tone = dp*1.35 + (b1.b-.5)*.8 + (b2.g-.5)*.4;
      vec3 body = mix(c_shallow, c_mid, smoothstep(.15, 1.7, tone));
      body = mix(body, c_deep, smoothstep(1.5, 4.4, tone + smoothstep(8., 46., D)*2.4));
      vec3 c = body*mix(.80, 1.08, smoothstep(-.1, .6, dot(n, uSun) + (b2.b-.5)*.3));
      vec4 f = foamAt(m);
      #ifdef FAR
        f = vec4(0.);
      #endif
      c = mix(c, mix(c_shallow, c_foam, .22), f.a*.42*(1.-face));          // milky with trapped air

      // ---- light through the wave. Long threads of water climb the face and vary its thickness.
      vec2 tq = vec2(from*.030, vP.x*.062 + from*.006 + (b2.g-.5)*.012)*mix(1.7, 1., big) + vec2(id*.17, id*.37);
      float thread = mix(.5, brush(tq).b, mix(.42, 1., big));
      float fine = texture2D(uNoise, vec2(vP.x*mix(1.3, .62, big) + id*.71, from*.09 + .3)).g;
      float depth = thick*(.55 + .9*thread)*mix(1., .75, fine*mix(.4, 1., big)) + .02*H;
      float seeSun = max(dot(-V, uSun), 0.);
      // It comes through where the light stands on the far side of the wave, out at sea. Once the sun has gone behind the
      // town, the crests take it from the front instead.
      float sun = uBeam*(1.-uNight), open = sun > 0. ? sunlit(vP) : 0., beam = sun*open, sea = smoothstep(-.45, .35, -uSun.z);
      float pass = exp(-depth*mix(1.25, .95, uDay)*3.4/max(H, .9));
      vec3 wall = mix(c_deep*.72, c_mid, smoothstep(.0, .75, up + (thread-.5)*.35));
      vec3 lit = mix(c_glow*.92, mix(c_glow, c_sun, .5)*1.12, smoothstep(.62, 1., pass)*mix(1., .35, smoothstep(.48,.62,st)));
      lit *= mix(1., .62 + .5*thread, smoothstep(.46,.6,st));                 // once thrown, the sheet has the dark hollow behind it
      wall = mix(wall, lit, smoothstep(.08, .82, pass)*(.62 + .5*pow(seeSun, 3.))*mix(.72, 1.12, sea*max(beam, uNight)));
      // inside the hollow, under the thrown lip, it is dark
      float hollow = smoothstep(.40, .55, st)*smoothstep(.50,.60,q)*smoothstep(.86,.68,q)*smoothstep(.86,.72,st);
      wall = mix(wall, c_deep*.55 + c_mid*.12, hollow*.72*(1.-smoothstep(.45,.95,pass)));
      wall = mix(wall, wall*1.35 + c_glow*.05, smoothstep(.50,.80,thread)*smoothstep(1.,.3,up)*.8);
      c = mix(c, wall, face);
      // the same light at the top of any swell, before it breaks
      c = mix(c, lit, smoothstep(.55,1.02,up)*smoothstep(.10,.3,st)*(1.-white)*tall*smoothstep(.24,.36,q)*.55*(1.-face));

      // ---- what it reflects
      float nv = max(dot(n, V), 0.), fr = .025 + .95*pow(1.-nv, 4.6);
      vec3 r = reflect(-V, n); r.y = abs(r.y)+.01;
      vec3 rc = skyGrad(normalize(r)) + cityIn(normalize(r));
      float flatness = smoothstep(.5, .1, abs(vP.y - .15*step(D, 30.)))*smoothstep(.80,.98,n.y);
    #ifdef NEAR
      vec4 mir = mirrorAt(vP, n.xz*vec2(.10,.16), .05);
      rc = mix(rc, mir.rgb/max(mir.a, .001), mir.a*flatness*smoothstep(46., 30., D));
    #endif
      c = mix(c, rc, clamp(fr*(1.-face*.72) + .10*flatness*(1.-face), 0., .82));

      // glitter: short horizontal dabs, not dots
      vec3 h = normalize(uDisc + V);
      float g = pow(max(dot(normalize(vec3(n.x*1.2, n.y, n.z*.8)), h), 0.), 200.);
      float dab = brush(vec2(xz.x*.14, xz.y*.36+t*.06)).b;
      c += c_sun*uBeam*mix(open, 1., uNight)*smoothstep(.14,.6, g*(.2+dab*1.35))*mix(.55, 1.15, uDay)*(1.-face*.6);
      // and by day single sparks, spread wide over the ripples
      float spark = texture2D(uNoise, xz*vec2(.9,2.3)*mix(.35,1.,near) + vec2(t*.05,-t*.08)).a*texture2D(uNoise, xz*vec2(1.3,1.9)*mix(.3,1.,near) - vec2(t*.07,t*.04)).a;
      c += c_sun*beam*smoothstep(.55,.1,uDay)*smoothstep(.125,.185, spark*(.42+.60*pow(max(dot(n, h),0.), 6.)))*1.5*(1.-white)*(1.-face)*smoothstep(.55,.2,up*tall);

      // ---- lace on the surface, torn and stretched by the water that carries it
      float climb = mix(1., .30, face);                                    // drawn out as it is pulled up the wall
      vec2 lm = vec2(m.x - drift.x, (m.y - drift.y)*climb)*mix(1.7, 3.4, face) + (b1.rg-.5)*.5;
      float soft = mix(.16, .07, near);
      float lace = max(laceAt(lm, f.g*mix(.64,.40,face), soft), laceAt(lm*1.7+3.1, f.r*mix(.70,.30,face), soft));
      #ifdef NEAR
        // it floats: a thin shadow on the water below it
        float under = laceAt(lm + uSun.xz*.09, f.g*.8, soft*1.6);
        c *= 1. - .22*under*(1.-lace)*smoothstep(.1,.5,f.g)*(1.-face);
      #endif
      float bub = texture2D(uNoise, lm*.62).a;
      lace = max(lace*(.80 + .2*bub), smoothstep(.45,.9,bub)*smoothstep(.12,.42,f.g)*smoothstep(.62,.4,f.g)*.55*near);

      // ---- the lip: a thin glassy sheet that opens into holes, then a net, then loose drops. It is
      // thrown unevenly, so it tears further in some places than in others and never hangs in folds.
      float tip = smoothstep(.34, .46, st)*tall*(1.-white), fall = smoothstep(.44, .72, st), ls = mix(3.1, 1., big);
      float patchy = texture2D(uNoise, vec2(vP.x*.052*ls + id*.31, id*.17 + from*.035*ls)).g*.6 + texture2D(uNoise, vec2(vP.x*.17*ls + id*.7, from*.14*ls)).g*.4;
      vec2 lean = vec2((patchy-.5)*2.6 + .35, 1.);                                // every stretch of it falls its own way
      vec2 tm = (vec2(vP.x, 0.) + lean*vec2(from, from*mix(1., .55, fall)) + (b2.rg-.5)*.7)*ls*1.15 + id*3.1;
      float edge = smoothstep(mix(.03, .05 + .22*patchy, fall), 0., abs(q-.5));   // 1 at the very lip
      float holes = texture2D(uNoise, tm*.23 + .13).g, beads = texture2D(uNoise, tm*.62 + vec2(0., -t*.05)).a;
      float weave = laceAt(tm, clamp(edge*mix(.40, .56, fall)*(.6+.8*holes) + .10*fall*step(q,.5), 0., 1.), .12);
      #ifndef FAR
        float torn = edge*smoothstep(.45,.60,st)*(.55 + .9*patchy);
        if(tip > .4 && st > .45 && torn > .30 + .55*holes && max(laceAt(tm*1.3, .62*(1.-torn*.55), .05), step(.45, beads)*step(torn, 1.05)) < .5) discard;
      #endif
      lace *= 1. - tip*smoothstep(.44, .52, st);                              // what floated on the water does not hang from the lip
      float fray = tip*weave*smoothstep(.22,.36,q)*smoothstep(.80,.62,q);
      lace = max(lace, fray);

      // ---- broken water: a net of froth pouring down the front, milky water showing between the threads
      vec2 fw = vec2(vP.x + id*5.3 + (b2.r-.5)*.5, arc*.72 + t*1.15*mix(.5, 1., big))*mix(2.4, 1., big);
      float age = smoothstep(.80, 1., st), heap = texture2D(uNoise, fw*.075).g;
      float body2 = smoothstep(.15,.33, q + (heap-.5)*.2)*smoothstep(1.0,.91, q + (b3.r-.5)*.10);
      float churn = smoothstep(.68, .73, st)*smoothstep(.85, .755, st)*tall;   // the moment it lands: everything is froth
      body2 = max(body2, churn*smoothstep(.0,.12,q)*smoothstep(1.,.95,q));
      float dense = (mix(.60, .46, age) + .13*churn)*mix(.52, 1.16, smoothstep(.15,.95, up*1.7 + (heap-.5)*1.6));
      float net = max(laceAt(fw*1.3, dense, .15), laceAt(fw*3.1+1.7, dense*.92, .20)*.85);
      float cover = net*max(white, churn)*body2;
      float foam = clamp(max(lace, cover), 0., 1.);

      // light: tops catch it, hollows fall into violet, and it glows where the sun is behind
      float froth = texture2D(uNoise, fw*.52).a, small = texture2D(uNoise, fw*.24).r;
      float key = mix(dot(n, uSun)*.8 + .3*n.y, up*.75 - .12, white) + (heap-.5)*1.1*white + (small-.5)*.35 + (froth-.4)*.18;
      float sunny = smoothstep(.12, .62, key);
      vec3 shade = mix(mix(c_foamShade, c_foam, .12), mix(c_foamShade, c_foam, .62), smoothstep(-.25,.45,key));
      vec3 fc = mix(shade, c_foam*1.03, mix(.55+.45*sunny, sunny, white));
      vec3 milk = mix(mix(c_glow, c_foamShade, .50), mix(c_mid, c_deep, .35), smoothstep(.95,.15, up*1.5 + (heap-.5))*.85);
      milk = mix(milk, mix(c_foamShade, c_foam, .45), churn*.6);
      c = mix(c, milk, max(white, churn)*body2*.88);
      fc = mix(fc, fc*mix(vec3(.80,.84,1.), vec3(1.10,1.02,.92), open), sun*smoothstep(.85,.4,uSol.y));
      fc += c_sun*mix(.12,.5,uDay)*uBeam*pow(seeSun, 4.)*mix(.5,1.,white)*smoothstep(.45,1.1,up*mix(1.,1.7,white));
      fc += c_sun*fray*seeSun*.25;
      c = mix(c, fc, foam*mix(.88,.95,white)*(1.-.35*face*(1.-tip)*(1.-white)));

      c = haze(c, -V, dist);
      float alpha = 1.;
    #ifdef NEAR
      alpha = max(smoothstep(.0, .55, dp), foam*smoothstep(-.02,.05,dp))*smoothstep(-1.6, .2, D);
      alpha = max(alpha, smoothstep(.3,.5,H)*step(.6, D)*smoothstep(.05,.2,up));
      if(alpha < .01) discard;
    #endif
      gl_FragColor = vec4(c, alpha); }`,
  })
