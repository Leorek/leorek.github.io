import { BackSide, ShaderMaterial, SphereGeometry, type IUniform } from 'three'
import { cloudGLSL, cloudUniforms } from './clouds'
import { commonGLSL } from './glsl'

export const skyGeometry = () => new SphereGeometry(4000, 48, 24)

export const skyMaterial = (uniforms: Record<string, IUniform>) =>
  new ShaderMaterial({
    uniforms: cloudUniforms(uniforms),
    side: BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
    ${commonGLSL}
    uniform float uClock; varying vec3 vD;
    ${cloudGLSL}
    // how far from the middle of a disc, measured flat on the picture, so it stays round near the edges
    vec2 from(vec3 d, vec3 body){ vec3 a = mat3(viewMatrix)*d, b = mat3(viewMatrix)*body; return b.z > -.05 ? vec2(9.) : a.xy/-a.z - b.xy/-b.z; }
    float sea(vec2 p, vec2 at, float r){ return smoothstep(r*1.25, r*.55, length(p-at)); }
    void main(){
      vec3 d = normalize(vD);
      float az = atan(d.x, -d.z) - .63, el = d.y;
      vec3 b1 = brush(vec2(az*.55, el*1.3)), b2 = brush(vec2(az*1.7, el*3.9)+.4);
      vec3 q = normalize(d + vec3(0., (b1.b-.5)*.030 + (b2.b-.5)*.012, 0.));
      vec3 c = skyGrad(q);
      c *= 1. + (b1.b-.5)*.07;

      // the sun: a painted disc with a ragged halo
      vec2 onMoon = from(d, uLuna); float ang = length(from(d, uSol)), far = length(onMoon), rag = (b2.b-.5)*.006;
      float R = mix(.030, .037, uDay);
      vec3 core = mix(vec3(1.5,1.42,1.2), mix(vec3(1.5,1.16,.62), vec3(1.6,.98,.42), smoothstep(.5,1.,uDay)), smoothstep(0.,.5,uDay));
      c = mix(c, c_sun*1.15, smoothstep(R*3.4, R*1.1, ang+rag*2.)*.34);
      c = mix(c, core, smoothstep(R+.0025, R-.0015, ang+rag*.22));

      // stars: few, uneven, and gone near the horizon
      vec2 sp = vec2(az, el)*46., sc = floor(sp); vec4 sh = fract(sin(vec4(dot(sc, vec2(127.1,311.7)), dot(sc, vec2(269.5,183.3)), dot(sc, vec2(419.2,371.9)), dot(sc, vec2(71.7,533.1))))*43758.5453);
      float mag = pow(sh.z, 5.), sr = mix(.0011, .0021, mag);
      float star = smoothstep(sr, sr*.25, length(sp-sc-.5-(sh.xy-.5)*.8)/46.)*step(.80, sh.w)*mix(.40, 1.1, mag)*(.82+.18*sin(uClock*(1.+sh.x*2.)+sh.y*40.));
      star *= smoothstep(.02,.16,el)*smoothstep(.05,.16,far)*smoothstep(.35,1.,uNight);

      // the moon: a pale painted disc with its grey seas, lit from the side the sun is on
      float M = .029; vec2 mq = onMoon/M, mp = mq + (brush(onMoon*9.).gb-.5)*.45;
      float seas = max(max(sea(mp, vec2(-.38,.34), .40), sea(mp, vec2(.12,.42), .26)), max(max(sea(mp, vec2(.42,.16), .27), sea(mp, vec2(-.52,-.12), .34)), sea(mp, vec2(-.14,-.36), .22)));
      vec3 mr = normalize(cross(uLuna, vec3(0,1,0))), mu = cross(mr, uLuna);
      float bright = smoothstep(-.10, .16, dot(vec3(mq, sqrt(max(1.-dot(mq,mq), 0.))), vec3(dot(uSol,mr), dot(uSol,mu), -dot(uSol,uLuna))) + (b2.g-.5)*.05);
      c += vec3(.10,.13,.20)*smoothstep(M*4.6, M*.9, far+rag*3.)*uMoon*uNight*(.5-.5*dot(uSol,uLuna));
      vec3 face = mix(vec3(1.10,1.10,1.05), vec3(.48,.57,.82), seas*.85);
      c = mix(c, mix(c*1.12+.02, face, bright), smoothstep(M+.0022, M-.0015, far+rag*.18)*uMoon);

      vec4 vapour = clouds(d);
      c = c*(1.-vapour.a) + vapour.rgb;
      star *= 1.-vapour.a; c += vec3(.86,.92,1.)*star;
      gl_FragColor = vec4(c, 1.-min(star*3., 1.)); }`, // no alpha on a star: the paint filter would swallow it,
  })
