import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, ShaderMaterial, type IUniform } from 'three'
import { commonGLSL } from './glsl'
import { wavesGLSL } from './waves'

/**
 * Spray has no simulation: every drop is a function of the crest that threw it. Most are fine
 * droplets; a few are veils of mist, drawn first so the drops stay crisp over them.
 */
export function sprayGeometry(count: number, veils: number) {
  const g = new InstancedBufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  const seed = new Float32Array(count * 4)
  const kind = new Float32Array(count * 2)
  let s = 77
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < count; i++) {
    seed.set([rnd(), rnd(), rnd(), rnd()], i * 4)
    // 0 thrown by the lip, 1 leaping where it lands, 2 blown back off the crest, 3 spat by the white water
    const k = rnd()
    kind.set(i < veils ? [k < 0.62 ? 1 : 2, 1] : [k < 0.2 ? 0 : k < 0.62 ? 1 : k < 0.8 ? 2 : 3, 0], i * 2)
  }
  g.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4))
  g.setAttribute('aKind', new InstancedBufferAttribute(kind, 2))
  g.instanceCount = count
  return g
}

/** late: drawn over the finished paint, so it has to do its own depth test. */
export const sprayMaterial = (uniforms: Record<string, IUniform>, late: boolean) =>
  new ShaderMaterial({
    uniforms,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    depthTest: !late,
    defines: late ? { LATE: 1 } : {},
    vertexShader: /* glsl */ `
    attribute vec4 aSeed; attribute vec2 aKind; varying vec2 vU; varying vec4 vS; varying vec3 vP;
    uniform float uX; uniform vec2 uRes;
    ${wavesGLSL}
    float r1(float k){ return fract(sin(dot(aSeed, vec4(12.9, 78.2, 37.7, 9.1)) + k*4.7)*43758.55); }
    void main(){
      vec4 s = aSeed; bool veil = aKind.y > .5; float kind = aKind.x;
      // bursts gather in clusters along the wave
      float x = uX - 1. + 8.*s.x + 74.*pow(s.x, 2.6) + (r1(1.)-.5)*.8;
      float n = floor((uTime + travel(4.) - KX*x)/P + .28);  // the crest breaking here now: a big one further out counts first
      for(int i=0;i<3;i++) if(crestD(n+1., x) < breakD(n+1., x)+1.+smoothstep(.95,1.55,sizeAt(n+1.,x))*6.) n += 1.;
      float Dc = crestD(n, x), Db = breakD(n, x), c = max(crestC(Dc), 1.), m = waveM(n, x), sc = breakScale(n,x), H = waveH(n, x, Dc), L = max(.42, H*.80);
      float big = smoothstep(.9, 2.6, m), rate = c/(sc*4.6), real = (Db - Dc)/c;   // small waves live faster; real: seconds since it began to pitch here
      float heavy = smoothstep(.96,1.54,sizeAt(n,x));
      real = mix(real,travel(Db)-travel(Dc),heavy);
      float burst = pow(vn(vec2(x*mix(1.3, .42, big) + n*7.7, n)), 1.5);
      float life = (veil ? 2.0 : 1.0) + .9*s.z, slot = floor((real + s.y*life)/life), age = real + s.y*life - slot*life, born = (real - age)*rate;
      float on, a = 1., drag = veil ? 1.6 : .35, g = veil ? 1.4 : 9.; vec3 p, v;
      vec3 j = vec3(r1(2.)-.5, r1(3.), r1(4.)-.5);
      float Dn = mix(Dc+c*age,untravel(travel(Dc)+age),heavy);
      born = mix(born,(Db-Dn)/(sc*4.6),heavy);
      float launch = mix(H,waveH(n,x,Dn),heavy);
      float reach = min(max(.42,launch*.80),(Dn-untravel(travel(Dn)-P))*.475/3.6);
      if(kind < .5){                                       // the lip frays as it flies
        on = smoothstep(.0,.35,born)*smoothstep(1.7,1.1,born);
        float fall = smoothstep(.2,1.4,born);
        p = vec3(x, launch*mix(1.02,.35,fall), -(Dn - mix(L,reach,heavy)*mix(.8,1.6,fall)));
        if(heavy>0.){
          float st = stageAt(n,x,Dn);
          vec2 lip = texture2D(uProfile,vec2(.5,st)).xy;
          lip += pitchAt(st);
          p = mix(p,vec3(x,launch*(lip.y+.09*j.z),-Dn+reach*lip.x),heavy);
          on *= 1.-heavy*smoothstep(.64,.73,st);
        }
        v = vec3(j.x*1.6, (1.-fall)*1.6 + j.y*1.8, c*(1.05+.5*j.z+.35*heavy))*vec3(vec2(mix(.4, 1., big)), 1.);
        v.y -= heavy*fall*(3.9+3.5*j.z);
        v.z += heavy*(2.1*j.y-1.);
      } else if(kind < 1.5){                               // splash-up
        on = smoothstep(1.15,1.45,born)*smoothstep(4.4,1.7,born);
        float lift = launch*(.18 + 1.9*burst*(.25+.75*j.y))*mix(1.,.55,smoothstep(1.6,3.8,born));
        p = vec3(x, launch*.10, -(Dn - mix(L,reach,heavy)*(1.75 + j.z*.5)));
        v = vec3(j.x*(veil ? 1.5 : 4.2)*mix(.3, 1., big), sqrt(2.*9.*lift)*(veil ? .85 : 1.), c*(.55+.7*r1(5.)));
      } else if(kind < 2.5){                               // the wind lifts the crest and carries it back out to sea
        on = smoothstep(-1.6,-.4,born)*smoothstep(2.4,.8,born)*smoothstep(.25,.6,burst+.2);
        on = mix(on, smoothstep(-1.6,-.46,born)*(1.-smoothstep(.17,.91,born))*(.28+burst),heavy);
        p = vec3(x, launch*(1.0+.05*j.z), -(Dn - L*.35)); v = vec3(-.6+j.x, 1.0+1.9*j.y, -c*.10 - 2.4*r1(6.))*mix(.35, 1., big); drag = .5; g = veil ? .5 : 2.6;
      } else {                                             // low spatter along the front
        on = smoothstep(2.4,3.2,born)*smoothstep(9.,5.,born);
        p = vec3(x, H*(.28+.3*j.z), -(Dn - L*1.35)); v = vec3(j.x*2.4*mix(.4, 1., big), (1.4+3.0*j.y*burst*1.6)*mix(.4, 1., big), c*(.9+.5*r1(7.)));
      }
      float e = (1.-exp(-drag*age))/drag; p.xz += v.xz*e; p.y += v.y*e - .5*g*age*age; v.y = v.y*exp(-drag*age) - g*age;
      a = on*smoothstep(.25,.7,launch)*mix(veil ? .35 : .8, 1., big);
      if(kind<.5) a *= 1.-heavy*(.26+.74*smoothstep(.19,.74,age));
      float k = age/life;
      if(k < 0. || k > 1. || a < .02 || p.y < sandY(p.xz)-.1){ gl_Position = vec4(2.,2.,2.,1.); return; }
      vec4 mv = viewMatrix*vec4(p, 1.); vec2 q = position.xy; float size;
      vec2 vv = (viewMatrix*vec4(v,0.)).xy; float sp = length(vv); vec2 d = vv/max(sp,1e-3);
      if(veil){
        size = mix(.4,1.2,s.w)*(.5+1.6*k)*mix(.22, 1.2, smoothstep(.5, 5., m));
        q = q.x*vec2(d.y,-d.x)*.62 + q.y*d*1.25; a *= (1.+heavy*(kind>1.5 ? 1.12 : .21))*smoothstep(0.,.12,k)*(1.-smoothstep(.35,1.,k))*(kind > 1.5 ? .40 : .55);
      } else {
        size = mix(.0045, .017, pow(s.w, 4.))*mix(.8, 1.4, big);
        float px = -mv.z/(projectionMatrix[1][1]*uRes.y*.5), least = px*.62; // never thinner than a pixel, only fainter
        a *= min(1., pow(size/least, 1.3)); size = max(size, least);
        q = q.x*vec2(d.y,-d.x) + q.y*d*(1.+min(sp*.42, 4.)); a *= smoothstep(0.,.05,k)*(1.-smoothstep(.7,1.,k));
      }
      mv.xy += q*size; vU = position.xy; vS = vec4(s.x*7.+s.w*3., k, a, veil ? 1. : 0.); vP = p;
      gl_Position = projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `
    ${commonGLSL}
    varying vec2 vU; varying vec4 vS; varying vec3 vP;
    #ifdef LATE
      uniform sampler2D uDepth; uniform vec2 uRes, uRange;
    #endif
    void main(){
      float r = length(vU); if(r > 1.) discard;
      vec3 V = normalize(vP-cameraPosition); float dist = length(vP-cameraPosition), back = pow(max(dot(V,uDisc),0.), 4.)*uBeam, a;
      vec3 c;
      if(vS.w < .5){ a = smoothstep(1.,.35,r); c = mix(c_foam, c_foam + c_sun*.5, back); }
      else {
        // a veil: combed threads of fine drops, thinning from the edges, with no outline
        vec4 t1 = texture2D(uNoise, vec2(vU.x*.16 + vS.x, vU.y*.05 + vS.x*1.7 - vS.y*.10)), t2 = texture2D(uNoise, vec2(vU.x*.42, vU.y*.17) + vS.x*3.1);
        float body = pow(1.-r*r, 1.6);
        a = body*smoothstep(.25,.95, t1.g*.55 + t2.g*.45 + (t2.a-.35)*.22 + body*.30 - vS.y*.22);
        c = mix(mix(mix(c_foamShade, c_glow, .4), c_foam, .42), c_foam + c_sun*.35, back*.8 + .25*t1.g);
      }
    #ifdef LATE
      float z = texture2D(uDepth, gl_FragCoord.xy/uRes).r, there = uRange.x*uRange.y/(uRange.y - z*(uRange.y-uRange.x));
      a *= smoothstep(-.05, vS.w > .5 ? 1.2 : .05, there*1.03 - dist*dot(V, -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])));
    #endif
      gl_FragColor = vec4(haze(c, V, dist), a*vS.z); }`,
  })
