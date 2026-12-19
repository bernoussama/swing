import * as T from 'three'

const sheet=new T.PlaneGeometry(1,1).translate(0,-.5,0)
const flareSheet=new T.PlaneGeometry(1,1)
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v))

// Premultiplied blend: the feathered blue halo still reads on the pale study
// backdrop, while the overdriven white core clips to white over the dark city.
const glowBlend={
  transparent:true,depthWrite:false,side:T.DoubleSide,
  blending:T.CustomBlending,blendEquation:T.AddEquation,
  blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
  blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor
}

// Cylindrical billboard: the sheet turns around the jet axis to face the
// camera, so there is one clean cross-section instead of two overlapping ones.
const JET_VERT=`varying vec2 st;
  void main(){
    st=uv;
    vec4 root=modelViewMatrix*vec4(0.,0.,0.,1.);
    vec3 axis=modelViewMatrix[1].xyz;
    float span=length(axis);
    axis/=max(span,1e-5);
    float girth=length(modelViewMatrix[0].xyz);
    vec3 side=cross(axis,normalize(root.xyz));
    float bend=length(side);
    if(bend<1e-4) side=abs(axis.z)<.9?normalize(cross(axis,vec3(0.,0.,1.))):vec3(1.,0.,0.);
    else side/=bend;
    vec3 p=root.xyz+side*(position.x*girth)+axis*(position.y*span);
    gl_Position=projectionMatrix*vec4(p,1.);
  }`

// One straight, tapered exhaust sheet. `t` runs 0 at the port to 1 at the tip
// and `x` is the absolute cross coordinate. A compact shoulder opens from the
// nozzle into a conical core, a cyan sheath and two feathered blue envelopes.
const JET_FRAG=`varying vec2 st;
  uniform float time, speed, glow;
  void main(){
    float s=clamp(speed,0.,1.);
    float t=clamp(1.-st.y,0.,1.);
    float x=abs(clamp(st.x*2.-1.,-1.,1.));
    float rem=max(1.-t,0.);
    // Short shoulder at the port, then a steady cone that narrows to a point.
    float shoulder=exp(-t*mix(15.,20.,s));
    float coreW=max(mix(.3,.24,s)*pow(rem,mix(1.04,.86,s))*(1.+.16*shoulder),1e-4);
    float innerW=max(mix(.5,.44,s)*pow(rem,mix(.9,.76,s))*(1.+.22*shoulder),1e-4);
    float haloW=max(mix(.7,.62,s)*pow(rem,mix(.7,.62,s))*(1.+.34*shoulder),1e-4);
    float bloomW=max(min(haloW*1.18+.045,.86),.045);
    float c=x/coreW, u=x/innerW, v=x/haloW, w=x/bloomW;
    float edge=1.-smoothstep(.86,1.,x);
    // Feather both ends of the sheet: the port flare covers the feathered root,
    // and the taper closes the tip without a hard seam across the quad.
    float root=smoothstep(0.,.12,t);
    float tip=1.-smoothstep(.9,1.,t);
    // White-hot core cooling to blue-white, then a cyan and blue tail.
    float core=(1.-smoothstep(.34,1.,c))*(1.-.8*smoothstep(.3,.92,t));
    float inner=exp(-2.3*u*u)*edge;
    float halo=exp(-2.5*v*v)*edge;
    float bloom=exp(-2.1*w*w)*edge;
    vec3 hot=mix(vec3(1.,.985,.96),vec3(.74,.9,1.),smoothstep(.4,.94,t));
    vec3 cyan=vec3(.55,.82,1.);
    vec3 blue=vec3(.15,.4,1.);
    vec3 violet=vec3(.2,.34,1.);
    vec3 col=hot*core*1.9+cyan*inner*.76+blue*halo*.58+violet*bloom*.3;
    float alpha=core*.95+inner*.48+halo*.35+bloom*.18;
    // Only a slow brightness breath: no sway, lick or other lateral motion.
    float breathe=1.+.028*sin(time*29.-t*3.)*(1.-.5*s);
    float g=clamp(glow,0.,2.)*breathe*root*tip;
    gl_FragColor=vec4(col*g,clamp(alpha*g,0.,1.));
  }`

// Camera-facing bloom at the port. The quad is offset in view space so the
// compact white flash stays round and covers the seam where the sheet begins.
const FLARE_VERT=`varying vec2 p;
  uniform float size;
  void main(){
    p=position.xy*2.;
    float fit=(length(modelViewMatrix[0].xyz)+length(modelViewMatrix[1].xyz))*.5;
    vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
    center.xy+=position.xy*2.*size*fit;
    gl_Position=projectionMatrix*center;
  }`

const FLARE_FRAG=`varying vec2 p;
  uniform float time, speed, glow;
  void main(){
    float s=clamp(speed,0.,1.);
    float r=length(p);
    float edge=1.-smoothstep(.72,1.,r);
    vec3 hot=vec3(1.,.985,.96);
    vec3 cyan=vec3(.58,.84,1.);
    vec3 blue=vec3(.17,.42,1.);
    vec3 violet=vec3(.2,.34,1.);
    float core=exp(-r*r*mix(26.,32.,s));
    float inner=exp(-r*r*9.);
    float halo=exp(-r*r*3.3)*edge;
    float bloom=exp(-r*r*1.8)*edge;
    vec3 col=hot*core*1.95+cyan*inner*.62+blue*halo*.46+violet*bloom*.22;
    float alpha=core*.95+inner*.44+halo*.26+bloom*.14;
    float breathe=1.+.03*sin(time*29.)*(1.-.5*s);
    float g=clamp(glow,0.,2.)*breathe;
    gl_FragColor=vec4(col*g,clamp(alpha*g,0.,1.));
  }`

// A wrist or boot jet. `power` drives length, `width` the girth; the optional
// `fx` ({speed: 0..1, glow: 0..2}) tightens and brightens the plume. Without
// `fx` the legacy viewer still gets a sensible speed from `power`.
export function plume(parent,y,z,radius,seed){
  const nozzle=new T.Group()
  parent.add(nozzle)
  nozzle.position.set(0,y,z)

  const jetMaterial=new T.ShaderMaterial({
    ...glowBlend,
    uniforms:{time:{value:0},speed:{value:0},glow:{value:1}},
    vertexShader:JET_VERT,fragmentShader:JET_FRAG
  })
  const jet=new T.Group()
  nozzle.add(jet)
  const sheetMesh=new T.Mesh(sheet,jetMaterial)
  sheetMesh.frustumCulled=false
  jet.add(sheetMesh)

  const flareMaterial=new T.ShaderMaterial({
    ...glowBlend,
    uniforms:{time:{value:0},speed:{value:0},glow:{value:1},size:{value:0}},
    vertexShader:FLARE_VERT,fragmentShader:FLARE_FRAG
  })
  const flare=new T.Mesh(flareSheet,flareMaterial)
  flare.frustumCulled=false
  flare.renderOrder=1
  nozzle.add(flare)

  // A pilot can rotate a wrist or tuck a boot without reversing thrust.
  // Keep the exhaust rooted at its port and steer it in the suit frame.
  const down=new T.Vector3(0,-1,0), direction=new T.Vector3()
  const inverse=new T.Quaternion()
  return (time,power,width,fx,axis)=>{
    power=Math.max(0,+power||0)
    width=Math.max(.05,+width||1)
    // Legacy callers get a sensible speed from power: Hover stays soft, Boost tightens.
    const q=clamp((power-.9)/.65,0,1)
    const fallback=q*q*(3-2*q)
    const speed=fx&&Number.isFinite(fx.speed)?clamp(fx.speed,0,1):fallback
    const glow=fx&&Number.isFinite(fx.glow)?clamp(fx.glow,0,2):1
    if(axis){
      parent.getWorldQuaternion(inverse).invert()
      direction.copy(axis).applyQuaternion(inverse).normalize()
      nozzle.quaternion.setFromUnitVectors(down,direction)
    }
    const clock=time+seed
    nozzle.visible=power>.001&&glow>.001
    if(!nozzle.visible) return
    jetMaterial.uniforms.time.value=clock
    jetMaterial.uniforms.speed.value=speed
    jetMaterial.uniforms.glow.value=glow
    flareMaterial.uniforms.time.value=clock
    flareMaterial.uniforms.speed.value=speed
    flareMaterial.uniforms.glow.value=glow
    flareMaterial.uniforms.size.value=radius*(3.2+.8*speed)*width

    const length=radius*(10+1.2*speed)*power
    const girth=radius*(6.2+2*speed)*width
    jet.scale.set(girth,length,girth)
  }
}
