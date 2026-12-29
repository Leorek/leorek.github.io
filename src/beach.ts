import { PlaneGeometry, ShaderMaterial, type IUniform } from 'three'
import { commonGLSL } from './glsl'
import { sandGLSL } from './sand'
import { foamGLSL } from './sim'
import { wavesGLSL } from './waves'

export function beachGeometry(n: number) {
  const g = new PlaneGeometry(460, 130, n, n)
  g.rotateX(-Math.PI / 2)
  g.translate(200, 0, 41)
  return g
}

export const beachMaterial = (uniforms: Record<string, IUniform>) =>
  new ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
    varying vec3 vP;
    ${wavesGLSL}
    void main(){ vP = position; vP.y = sandY(vP.xz); gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: /* glsl */ `
    ${commonGLSL}
    ${wavesGLSL}
    ${foamGLSL}
    ${sandGLSL}
    varying vec3 vP;
    void main(){
      vec3 V = cameraPosition - vP; float dist = length(V); V /= dist; vec2 xz = vP.xz;
      vec3 b1 = brush(xz*vec2(.045,.13)+.3), b2 = brush(xz*vec2(.17,.45)), b3 = brush(xz*1.4);
      vec2 rt = mat2(.79,.61,-.61,.79)*xz; float grain = texture2D(uNoise, rt*3.1).g*.6 + texture2D(uNoise, rt.yx*8.7+.2).a*.4, near = smoothstep(16., 3., dist);
      vec4 f = foamAt(xz);
      vec2 ed = edgeAt(xz.x); float inside = ed.x - xz.y + (b2.g-.5)*.12;
      float wet = smoothstep(.22,.82, f.b + (b2.g-.5)*.20 + (b1.g-.5)*.12), damp = max(smoothstep(.0,.22, f.b), .85*smoothstep(3.0, 1.7, xz.y + (b1.g-.5)*1.3));

      // ---- the surface: soft hollows, grain, and whatever has been written
      vec2 w = vec2(uSpan.w), crumb = vec2(b3.r-.5, grain-.5)*.004;
      float bank = .25 + 1.5*texture2D(uNoise, xz*1.05).g*b2.g*2.;                       // the sand never piles up evenly
      vec2 p0 = pressed(xz + crumb);
      float h0 = relief(p0, bank); vec2 slope = vec2(relief(pressed(xz + crumb + vec2(w.x,0)), bank)-h0, relief(pressed(xz + crumb + vec2(0,w.y)), bank)-h0)*vec2(1.0,.8);
      // low light rakes across it: whatever stands towards the sun throws a shadow this way
      vec2 to = normalize(uSun.xz+1e-5); float low = mix(.55, .16, uDay), shadow = 0.;
      if(max(p0.x, max(p0.y, pressed(xz + to*.03).x)) > .02) for(int i=1;i<=6;i++){ float k = float(i)*.0085; shadow = max(shadow, (relief(pressed(xz + to*k), bank)-h0)*.020 - k*low); }
      shadow = smoothstep(0., .010, shadow);
      float e = .25; vec2 lie = vec2(sandY(xz-vec2(e,0))-sandY(xz+vec2(e,0)), sandY(xz-vec2(0,e))-sandY(xz+vec2(0,e)))/(2.*e);
      vec3 base = normalize(vec3(lie.x, 1., lie.y));
      vec3 rough = vec3((b2.g-.5)*.30 + (grain-.5)*.35*near, 0., (b2.b-.5)*.34 + (b1.b-.5)*.24)*mix(1., .30, wet);
      vec3 n = normalize(base + rough - vec3(slope.x, 0., slope.y));
      vec3 flat_ = normalize(base + rough);

      vec3 sunny = normalize(uSun + vec3(0,.22,0));
      float ndl = dot(n, sunny), flatl = dot(flat_, sunny);
      float lit = smoothstep(.05,.35, ndl + (b1.b-.5)*.10)*.55 + smoothstep(.40,.90, ndl + (b2.b-.5)*.14)*.45;
      vec3 sand = mix(c_sandDark*mix(vec3(1.), c_amb*1.5, .30), c_sand, lit);
      sand *= .95 + .08*b1.g + (grain-.5)*.14*near;
      sand *= mix(.92, 1.04, smoothstep(.35,.62, b1.b*.6 + b1.g*.4));
      sand = mix(sand, mix(c_sandDark, sand, mix(.66,.42,uDay))*mix(.95,.86,uDay), damp*.55 + wet*.45);

      // low sun: every swell of the sand draws a long shadow behind it, and beyond the blocks' shadow the sand glows
      float sun = uBeam*(1.-uNight), open = sunlit(vP + vec3(0., 0., (b1.g-.5)*.5)), beam = sun*open;
      vec2 far = to*1.1; float ground = texture2D(uNoise, xz*.13).g + .5*texture2D(uNoise, rt*.31).g, ahead = texture2D(uNoise, (xz+far)*.13).g + .5*texture2D(uNoise, mat2(.79,.61,-.61,.79)*(xz+far)*.31).g;
      float rake = clamp((ground-ahead)*3.2, -1., 1.)*smoothstep(.75, .12, uSol.y)*beam*(1.-.65*wet);
      sand *= mix(vec3(1.), mix(vec3(.50,.54,.80), mix(vec3(1.44,1.50,1.72), vec3(1.42,1.10,.76), clamp(uDay*1.5,0.,1.)), open), sun*smoothstep(.85,.5,uSol.y));
      sand *= 1. + rake*mix(vec3(.16,.20,.12), vec3(.42,.28,.10), step(0., rake));

      // pebbles and bits of shell the tide has sorted
      vec2 pc = xz*4.6, pi = floor(pc), pk = vec2(h21(pi+3.), h21(pi+41.)); vec2 po = (pc-pi-.5-(pk-.5)*.6)*vec2(1.,1.5);
      float pr = (.05+.10*pk.y)*step(.955, h21(pi+17.)), pd = length(po), pm = smoothstep(pr, pr*.75, pd)*step(.01,pr);
      sand *= 1.-.45*smoothstep(pr*1.9, pr*.8, length(po-vec2(0.,pr*.7)))*step(.01,pr)*near;
      sand = mix(sand, mix(c_sandDark*.55, c_foam*.92, step(.5,pk.x))*mix(.75,1.1, smoothstep(-pr,pr,-po.y)), pm*near);

      // ---- wet sand mirrors the sky and the wave
      float nv = max(dot(vec3(0,1,0), V), 0.);
      vec3 rn = normalize(vec3((b2.g-.5)*.05, 1., (b2.b-.5)*.06) - vec3(slope.x, 0., slope.y)*.6);
      vec3 r = reflect(-V, rn); r.y = abs(r.y)+.01;
      vec3 rc = skyGrad(normalize(r)) + cityIn(normalize(r));
      vec4 mir = mirrorAt(vP, (b2.gb-.5)*vec2(.02,.03) + (b1.gb-.5)*vec2(.05,.02) - slope*.05, .06);
      rc = mix(rc, mir.rgb/max(mir.a,.001), mir.a*.85);
      float shine = wet*(.12 + mix(.32, .80, smoothstep(0., .5, uDay))*pow(1.-nv, 2.2))*mix(1., .35, smoothstep(.02,.4,p0.x));
      vec3 c = sand;

      // ---- the sheet of water running over it
      float film = smoothstep(0., .12, inside), deep = clamp(inside*.09, 0., .6);
      // light gathered by its ripples dances on the bottom
      float ca = texture2D(uNoise, xz*.30 + vec2(uTime*.03, uTime*.05)).r, cb = texture2D(uNoise, xz*.37 - vec2(uTime*.04, uTime*.02) + .4).r;
      c += c_sun*smoothstep(.62,1.1, ca+cb-.35)*film*smoothstep(.02,.2,deep)*mix(.40,.12,uDay)*(.25+.75*beam);
      c = mix(c, mix(c_shallow, c, exp(-deep*3.4)), film*.9);
      c = mix(c, rc, clamp(max(shine, film*(.10+.72*pow(1.-nv,2.4))), 0., .9));
      vec3 h = normalize(uDisc+V); float g = pow(max(dot(normalize(vec3((b2.g-.5)*.2-slope.x*.5,1.,(b2.b-.5)*.24-slope.y*.5)), h),0.), 150.);
      c += c_sun*uBeam*open*smoothstep(mix(.0,.15,uDay),mix(1.2,.6,uDay),g*(.5+b2.b))*max(wet*.7,film)*mix(.30,1.1,uDay);

      // ---- the writing: damp sand and shade down in the groove, light on every edge that faces the sun
      float dug = smoothstep(.30,.80,p0.x);
      c = mix(c, c_sandDark*mix(.44, .46, uDay), dug*(mix(.78, .64, uDay) + .14*uNight));
      c = mix(c, c_sandDark*mix(vec3(.42), c_amb*1.1, .35), shadow*mix(.62, .80, uDay));
      c = mix(c, c*.74, clamp((flatl-ndl)*1.2, 0., 1.)*.7);
      c += mix(c_sand, c_sun, .45+.35*uDay)*clamp((ndl-flatl)*1.6, 0., 1.)*(1.-shadow)*(mix(.36,.58,uDay) + 1.7*uNight)*(1.-.6*dug);

      // ---- foam at the edge, left behind as lace when the water draws back
      vec2 lm = xz - driftAt(xz)*.8 + (b1.rg-.5)*.3;
      float soft = .09, foam = max(laceAt(lm*2.2, f.g*.70, soft), laceAt(lm*3.6+3.1, f.r*.78, soft));
      foam *= smoothstep(-.25,.02,inside);
      float bub = texture2D(uNoise, lm*1.15).a;
      foam *= .72 + .36*bub;
      float rimW = mix(.03, .20, ed.y)*(.4+1.2*b2.g);
      float lip = smoothstep(rimW, rimW*.4, inside)*smoothstep(0.,.03,inside)*(.45+.55*ed.y);
      foam = max(foam, lip*smoothstep(.25,.6, bub*.6 + b3.r*.6));
      c *= 1. - .30*smoothstep(-.10,-.01,inside)*step(inside,0.)*damp;       // the edge stands a finger above the sand
      c *= 1. - .20*laceAt(lm*2.2 + uSun.xz*.10, f.g*.82, .2)*(1.-foam)*film;
      c = mix(c, mix(c_foamShade, c_foam, .62+.38*smoothstep(.2,.8,bub)), clamp(foam,0.,1.)*.92);
      gl_FragColor = vec4(haze(c, -V, dist), 1.); }`,
  })
