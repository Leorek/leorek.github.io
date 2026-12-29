// Painterly finish: an anisotropic Kuwahara filter (strokes follow the shapes), a little bloom and
// the final grade. Kuwahara after Kyprianidis et al., "Image and Video Abstraction by Anisotropic
// Kuwahara Filtering" (2009), with polynomial sector weights.
import { DepthTexture, HalfFloatType, LinearFilter, UnsignedByteType, Vector2, WebGLRenderTarget, type WebGLRenderer } from 'three'
import { palette } from './palette'
import { draw, pass } from './sim'

const rt = (type: typeof HalfFloatType | typeof UnsignedByteType = HalfFloatType) =>
  new WebGLRenderTarget(4, 4, { type, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter })

export class Post {
  scene: WebGLRenderTarget
  tensor = rt()
  tensorB = rt()
  paint = rt()
  bloomA = rt()
  bloomB = rt()
  px = { value: new Vector2() }
  sun = { value: new Vector2() }
  sunOn = { value: 0 }
  rim = { value: 0 } // the bright line around what stands against the glow, and where across the picture that is
  rimAt = { value: 0 }
  day: { value: number }
  constructor(day: { value: number }, samples: number, readonly painterly: boolean, near: number, far: number) {
    this.day = day
    this.scene = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, depthTexture: new DepthTexture(4, 4) })
    this.kuwahara.uniforms.uRange.value = new Vector2(near, far)
  }
  private src = { value: this.tensor.texture }
  private dir = { value: new Vector2() }

  private sobel = pass(
    /* glsl */ `uniform sampler2D uSrc; uniform vec2 uPx;
    float l(vec2 o){ vec3 c = texture2D(uSrc, vUv+o*uPx).rgb; return sqrt(dot(min(c,1.5), vec3(.3,.55,.15))); }
    void main(){ float a=l(vec2(-1,-1)),b=l(vec2(0,-1)),c=l(vec2(1,-1)),d=l(vec2(-1,0)),e=l(vec2(1,0)),f=l(vec2(-1,1)),g=l(vec2(0,1)),h=l(vec2(1,1));
      float x=(c+2.*e+h-a-2.*d-f)*.25, y=(f+2.*g+h-a-2.*b-c)*.25; o = vec4(x*x, y*y, x*y, 1.); }`,
    { uSrc: { value: null }, uPx: this.px },
  )
  private blur = pass(
    /* glsl */ `uniform sampler2D uSrc; uniform vec2 uDir;
    void main(){ vec4 s = vec4(0.); float w = 0.; for(int i=-4;i<=4;i++){ float k = exp(-float(i*i)/9.); s += texture2D(uSrc, vUv+uDir*float(i))*k; w += k; } o = s/w; }`,
    { uSrc: this.src, uDir: this.dir },
  )
  private kuwahara = pass(
    /* glsl */ `uniform sampler2D uSrc, uTensor, uDepth; uniform vec2 uPx, uRange;
    void main(){
      vec3 t = texture2D(uTensor, vUv).xyz;
      float D = sqrt(max((t.x-t.y)*(t.x-t.y)+4.*t.z*t.z, 0.)), l1 = .5*(t.x+t.y+D), l2 = .5*(t.x+t.y-D);
      vec2 v = vec2(l1-t.x, -t.z); v = length(v) > 1e-7 ? normalize(v) : vec2(0.,1.);
      float A = l1+l2 > 1e-7 ? (l1-l2)/(l1+l2) : 0., phi = -atan(v.y, v.x);
      // broad strokes far away, finer ones close by where detail tells the story
      float z = texture2D(uDepth, vUv).r, dist = uRange.x*uRange.y/(uRange.y - z*(uRange.y-uRange.x));
      float R = mix(2.0, 4.4, smoothstep(14., 300., dist))*clamp(1./(uPx.y*900.), .7, 1.15); // cost grows with R squared
      float a = R*clamp((1.+A), .1, 2.), b = R/(1.+A);
      float cs = cos(phi), sn = sin(phi);
      mat2 SR = mat2(.5/a, 0., 0., .5/b)*mat2(cs, -sn, sn, cs);
      int mx = int(sqrt(a*a*cs*cs + b*b*sn*sn)), my = int(sqrt(a*a*sn*sn + b*b*cs*cs));
      vec4 m[8]; vec3 s[8]; for(int k=0;k<8;k++){ m[k]=vec4(0.); s[k]=vec3(0.); }
      float zeta = 2./R, eta = .5;
      for(int j=-my;j<=my;j++) for(int i=-mx;i<=mx;i++){
        vec2 p = SR*vec2(i,j); float r2 = dot(p,p); if(r2 > .25) continue;
        vec3 c = min(texture2D(uSrc, vUv+vec2(i,j)*uPx).rgb, 4.);
        float w[8]; float sum = 0.; float q; vec2 k2 = p*2.;
        vec2 kv = zeta - eta*k2*k2;
        q = max(0., k2.y+kv.x); w[0]=q*q; q = max(0., -k2.x+kv.y); w[2]=q*q; q = max(0., -k2.y+kv.x); w[4]=q*q; q = max(0., k2.x+kv.y); w[6]=q*q;
        k2 = .70710678*vec2(k2.x-k2.y, k2.x+k2.y); kv = zeta - eta*k2*k2;
        q = max(0., k2.y+kv.x); w[1]=q*q; q = max(0., -k2.x+kv.y); w[3]=q*q; q = max(0., -k2.y+kv.x); w[5]=q*q; q = max(0., k2.x+kv.y); w[7]=q*q;
        for(int k=0;k<8;k++) sum += w[k];
        float g = exp(-3.125*r2*4.)/max(sum,1e-5);
        for(int k=0;k<8;k++){ float wk = w[k]*g; m[k] += vec4(c*wk, wk); s[k] += c*c*wk; } }
      vec4 acc = vec4(0.);
      for(int k=0;k<8;k++){ vec3 mu = m[k].rgb/max(m[k].w,1e-5); vec3 sd = abs(s[k]/max(m[k].w,1e-5) - mu*mu);
        float sg = sqrt(sd.r+sd.g+sd.b); float w = 1./(1.+pow(sg*26., 4.)); acc += vec4(mu*w, w); }
      vec3 paint = acc.rgb/acc.w; vec4 raw = texture2D(uSrc, vUv); // things that ask to stay crisp have no alpha
      o = vec4(mix(raw.rgb, paint, mix(.58, .90, smoothstep(8., 60., dist))*raw.a), 1.); }`,
    { uSrc: { value: null }, uTensor: { value: this.tensor.texture }, uDepth: { value: null }, uPx: this.px, uRange: { value: new Vector2() } },
  )
  private bright = pass(
    /* glsl */ `uniform sampler2D uSrc; void main(){ vec3 c = min(texture2D(uSrc, vUv).rgb, 3.); float l = max(c.r, max(c.g, c.b)); o = vec4(c*smoothstep(.92, 1.5, l), 1.); }`,
    { uSrc: { value: null } },
  )
  private grade = pass(
    /* glsl */ `uniform sampler2D uSrc, uBloom, uDepth; uniform vec2 uPx, uSunAt; uniform float uSunOn, uDay, uRim, uRimAt; uniform vec3 c_sun;
    float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){
      vec3 c = texture2D(uSrc, vUv).rgb;
      c += texture2D(uBloom, vUv).rgb*mix(.35,.75,uDay);
      // light spilling over the wave towards the lens
      vec2 d = (uSunAt - vUv)/22.; vec2 p = vUv; vec3 ray = vec3(0.); float w = 1.;
      p += d*h(gl_FragCoord.xy);
      for(int i=0;i<20;i++){ ray += texture2D(uBloom, clamp(p,0.,1.)).rgb*w; w *= .93; p += d; }
      c += ray*.030*uSunOn;
      // roofs, palms and castle catch the light that comes from behind them
      float z = texture2D(uDepth, vUv).r;
      if(uRim > .01 && z > .9965 && z < 1.){ vec2 s = vec2(sign(uRimAt-vUv.x)*uPx.x, uPx.y)*max(1., .0011/uPx.y), k = vec2(0.);
        for(int i=1;i<=3;i++){ float f = float(i); k.x += step(1., texture2D(uDepth, vUv+vec2(0., s.y*f)).r); k.y += step(1., texture2D(uDepth, vUv+vec2(s.x*f, 0.)).r); }
        c += c_sun*(k.x*.7+k.y*.5)/3.*uRim*exp(-abs(uRimAt-vUv.x)*1.5); }
      vec3 over = max(c-.8, 0.); c = min(c, .8) + .2*(1.-exp(-over/.28));
      float v = dot(vUv-.5, vUv-.5); c *= 1.-v*.34;
      c = mix(c*12.92, 1.055*pow(max(c,0.), vec3(1./2.4))-.055, step(.0031308, c));
      c += (h(gl_FragCoord.xy)-.5)*.018;
      o = vec4(c, 1.); }`,
    { uSrc: { value: null }, uBloom: { value: this.bloomA.texture }, uPx: this.px, uSunAt: this.sun, uSunOn: this.sunOn, uDay: { value: 0 }, uDepth: { value: null }, uRim: this.rim, uRimAt: this.rimAt, c_sun: palette.c_sun },
  )

  resize(w: number, h: number) {
    this.px.value.set(1 / w, 1 / h)
    this.scene.setSize(w, h)
    this.paint.setSize(w, h)
    for (const t of [this.tensor, this.tensorB]) t.setSize(w >> 1, h >> 1)
    for (const t of [this.bloomA, this.bloomB]) t.setSize(w >> 2, h >> 2)
  }
  private blurInto(gl: WebGLRenderer, a: WebGLRenderTarget, b: WebGLRenderTarget, s: number) {
    this.src.value = a.texture
    this.dir.value.set(s / a.width, 0)
    draw(gl, this.blur, b)
    this.src.value = b.texture
    this.dir.value.set(0, s / a.height)
    draw(gl, this.blur, a)
  }
  /** Turns the rendered scene into paint. Returns the picture, so more can be drawn on top. */
  paintOver(gl: WebGLRenderer) {
    let img = this.scene
    if (this.painterly) {
      this.sobel.uniforms.uSrc.value = img.texture
      draw(gl, this.sobel, this.tensor)
      this.blurInto(gl, this.tensor, this.tensorB, 1)
      this.kuwahara.uniforms.uSrc.value = img.texture
      this.kuwahara.uniforms.uDepth.value = img.depthTexture
      draw(gl, this.kuwahara, this.paint)
      img = this.paint
    }
    return img
  }
  finish(gl: WebGLRenderer, img: WebGLRenderTarget) {
    this.bright.uniforms.uSrc.value = this.scene.texture
    draw(gl, this.bright, this.bloomA)
    this.blurInto(gl, this.bloomA, this.bloomB, 1)
    this.blurInto(gl, this.bloomA, this.bloomB, 2.6)
    this.grade.uniforms.uSrc.value = img.texture
    this.grade.uniforms.uDepth.value = this.scene.depthTexture
    this.grade.uniforms.uDay.value = this.day.value
    draw(gl, this.grade, null)
  }
  dispose() {
    for (const t of [this.scene, this.tensor, this.tensorB, this.paint, this.bloomA, this.bloomB]) t.dispose()
    for (const m of [this.sobel, this.blur, this.kuwahara, this.bright, this.grade]) m.dispose()
  }
}
