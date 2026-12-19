import * as T from 'three'

// Short-lived additive effects for the flight playground: a layered shock ring
// for a burst and collision
// contacts with amber spark streaks and a soft dust puff. Same glow colours as
// the jets in thrust.js. effects(scene) returns {ring, impact, step, reset}.

const glow=`varying vec2 st;
  uniform float fade;
  uniform vec3 hot, cold;`

const VERT=`varying vec2 st;
  void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`

const f=n=>n.toFixed(3)
const ease=s=>1-(1-s)*(1-s)*(1-s)
const Z=new T.Vector3(0,0,1)
const SPARK=[[1,.95,.75],[1,.42,.08]]
const STREAK=`void main(){
  float edge=1.-abs(st.x*2.-1.);
  gl_FragColor=vec4(mix(cold,hot,edge),edge*fade);
}`
const TRAIL=`void main(){
  float edge=1.-abs(st.x*2.-1.);
  float tail=1.-st.y;
  gl_FragColor=vec4(mix(cold,hot,edge*edge),edge*tail*fade);
}`

function material(fragment,hot=[.89,1,1],cold=[.07,.63,1]){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    uniforms:{fade:{value:1},hot:{value:new T.Color(...hot)},cold:{value:new T.Color(...cold)}},
    vertexShader:VERT,fragmentShader:glow+fragment
  })
}

// View-facing blob that is dense in the middle and fades out to a soft rim.
// Normal blending reads as dust; additive reads as a round glow at the centre.
function soft(color,additive=false){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:additive?T.AdditiveBlending:T.NormalBlending,
    uniforms:{fade:{value:1},color:{value:new T.Color(...color)}},
    vertexShader:`varying vec3 vn, vv;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vn=normalize(normalMatrix*normal);vv=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform float fade; uniform vec3 color; varying vec3 vn, vv;
      void main(){float a=pow(max(dot(normalize(vn),normalize(vv)),0.),${additive?'4.5':'3.2'});gl_FragColor=vec4(color,a*fade);}`
  })
}

// Break up the orange perimeter while keeping the centre white. Sample
// in local space so the flame stays attached when the camera turns.
function flame(color){
  const mat=soft(color,true)
  mat.vertexShader=`varying vec3 local, vn, vv;
    void main(){
      vec4 mv=modelViewMatrix*vec4(position,1.);
      local=normal;
      vn=normalize(normalMatrix*normal);
      vv=normalize(-mv.xyz);
      gl_Position=projectionMatrix*mv;
    }`
  mat.fragmentShader=`varying vec3 local, vn, vv;
    uniform vec3 color;
    uniform float fade;
    void main(){
      float facing=max(dot(normalize(vn),normalize(vv)),0.);
      vec3 p=local*5.;
      p+=.65*sin(p.yzx*2.1+sin(p.zxy*3.));
      float turbulence=dot(sin(p)*cos(p.yzx),vec3(.28))+.16*sin(4.*p.x+3.*p.y);
      float heat=clamp(facing+turbulence*(1.2-facing),0.,1.);
      float alpha=heat*heat*smoothstep(.1,.75,facing);
      gl_FragColor=vec4(color*vec3(1.,heat,heat*heat),alpha*fade);
    }`
  return mat
}

// Segmented cyan arcs: a radial band of the disc cut into `count` soft-ended arcs.
function arcs(count,lo,hi,phase,gap){
  return material(`void main(){
    vec2 c=st*2.-1.;
    float r=length(c), a=atan(c.y,c.x)/6.2831853+.5;
    float theta=a*6.2831853;
    float ripple=.014*sin(theta*7.+fade*6.)+.009*sin(theta*19.-fade*4.);
    float d=(r-${f((lo+hi)/2)}+ripple)/${f(hi-lo)};
    float band=.76*exp(-160.*d*d)+.28*exp(-11.*d*d)+.4*exp(-360.*(d+.29)*(d+.29));
    float s=fract(a*${count}.+${f(phase)});
    float cut=smoothstep(0.,${f(gap)},s)*smoothstep(0.,${f(gap)},1.-s);
    gl_FragColor=vec4(mix(cold,hot,.75*exp(-100.*d*d)),band*cut*fade);
  }`,[.5,.95,1],[.04,.52,1])
}

export function effects(scene){
  const live=[]
  const disc=new T.RingGeometry(.72,1,80,1)
  const rod=new T.CylinderGeometry(1,1,1,10,1,true).rotateX(Math.PI/2).translate(0,0,.5)
  const blob=new T.SphereGeometry(1,20,12)

  function spawn(root,life,tick){
    const mats=new Set()
    root.traverse(o=>{if(o.isMesh) mats.add(o.material)})
    live.push({root,mats:[...mats],life,age:0,tick})
  }

  function kill(e){
    e.root.removeFromParent()
    for(const m of e.mats) m.dispose()
  }

  // A short pressure wash spreads across the pad, then rises behind the pilot.
  function liftOff(point,strength){
    const root=new T.Group()
    root.position.copy(point)
    scene.add(root)
    const vapour=soft([.76,.83,.92])
    const flare=new T.Mesh(blob,soft([.5,.78,1],true))
    root.add(flare)
    const clouds=Array.from({length:18},(_,i)=>{
      const m=new T.Mesh(blob,vapour)
      root.add(m)
      return m
    })
    spawn(root,.95,s=>{
      const spread=ease(s)
      flare.scale.set(1.5*spread+.4,.28+spread,1.5*spread+.4)
      flare.material.uniforms.fade.value=1.6*strength*(1-Math.min(1,s*3))**2
      vapour.uniforms.fade.value=strength*.64*(1-s)**2
      clouds.forEach((m,i)=>{
        const a=i*2.4, r=.15+spread*(1.1+.45*(i%4))
        m.position.set(Math.sin(a)*r,.08+s*(.55+.38*(i%3)),Math.cos(a)*r)
        const size=.18+spread*(.86+.22*(i%3))
        m.scale.set(size,size*(.38+s*.65),size)
      })
    })
  }

  // A shock ring that expands from world point `at`, facing world `normal`,
  // over `life` seconds: segmented outer and inner arcs, a central flash and
  // short radial streaks. Given a parent (the body), it travels with it.
  function ring(at,normal,size=2.6,life=.38,parent=scene){
    const root=new T.Group()
    parent.updateMatrixWorld(true)
    root.position.copy(parent.worldToLocal(at.clone()))
    parent.add(root)
    root.lookAt(at.clone().add(normal.lengthSq()>1e-8?normal:Z))

    const outer=new T.Mesh(disc,arcs(4,.82,.98,0,.09))
    const inner=new T.Mesh(disc,arcs(3,.88,.995,.33,.12))
    const halo=new T.Mesh(blob,soft([.2,.7,1],true))
    const flash=new T.Mesh(blob,soft([.82,.98,1],true))
    root.add(outer,inner,halo,flash)

    const matCool=material(STREAK,[.85,.99,1],[.12,.62,1])
    const matHot=material(STREAK,[1,1,1],[.4,.88,1])
    const streaks=[]
    for(let i=0;i<9;i++){
      const a=i/9*Math.PI*2+.35+(i%3)*.11
      const dir=new T.Vector3(Math.cos(a),Math.sin(a),0)
      const m=new T.Mesh(rod,i%3?matCool:matHot)
      m.quaternion.setFromUnitVectors(Z,dir)
      root.add(m)
      streaks.push({m,dir,r:.5+(i%3)*.06,len:.34+((i*37)%10)/10*.24,w:.012+(i%2)*.01})
    }

    spawn(root,life,s=>{
      const e=ease(s)
      outer.scale.setScalar(.25+size*1.06*e)
      outer.rotation.z=.35*s
      outer.material.uniforms.fade.value=Math.pow(1-s,1.15)
      const si=Math.min(1,s*1.15)
      inner.scale.setScalar(.2+size*.8*ease(si))
      inner.rotation.z=-.7*s
      inner.material.uniforms.fade.value=Math.pow(1-si,1.4)
      const sf=Math.min(1,s/.45)
      flash.scale.setScalar(size*(.12+.42*ease(sf)))
      flash.material.uniforms.fade.value=Math.pow(1-sf,2)
      halo.scale.setScalar(size*(.25+.85*e))
      halo.material.uniforms.fade.value=.55*Math.pow(1-s,2.6)
      const sk=Math.max(0,1-s/.82)
      matCool.uniforms.fade.value=matHot.uniforms.fade.value=sk*sk
      for(const st of streaks){
        const q=ease(Math.min(1,s/.7))
        st.m.position.copy(st.dir).multiplyScalar(size*(.5+st.r*.1+st.len*q))
        const w=st.w*size*(.6+.4*(1-s))
        st.m.scale.set(w,w,size*st.len*(.3+.7*(1-q*.7)))
      }
    })
  }

  // Collision contact at world `point` with outward world `normal`, scaled by
  // `strength` 0..1: a small amber flash, directional spark streaks and a soft
  // warm dust puff that drifts along the normal. No persistent state.
  function impact(point,normal,strength=1){
    const k=Math.min(1,Math.max(0,strength))
    if(!(k>0)) return
    const n=normal.clone()
    if(n.lengthSq()<1e-8) n.set(0,1,0)
    n.normalize()
    const root=new T.Group()
    root.position.copy(point)
    scene.add(root)

    const t1=new T.Vector3(0,1,0)
    if(Math.abs(n.y)>.9) t1.set(1,0,0)
    t1.cross(n).normalize()
    const t2=new T.Vector3().crossVectors(n,t1)

    const core=new T.Mesh(blob,soft([1,.84,.58],true))
    root.add(core)

    const sparks=[]
    const count=Math.round(6+6*k)
    for(let i=0;i<count;i++){
      const a=(i+.5)/count*Math.PI*2+(Math.random()-.5)*.5
      const spread=(.25+.45*Math.random())*(.55+.45*k)
      const dir=n.clone().addScaledVector(t1,Math.cos(a)*spread).addScaledVector(t2,Math.sin(a)*spread).normalize()
      const m=new T.Mesh(rod,material(TRAIL,SPARK[0],SPARK[1]))
      m.quaternion.setFromUnitVectors(Z,dir)
      root.add(m)
      sparks.push({
        m,dir,
        len:(.3+.75*k)*(.55+.6*Math.random()),
        w:(.012+.02*k)*(.75+.5*Math.random()),
        end:.55+.45*Math.random()
      })
    }

    const dustMat=soft([.42,.37,.33])
    const puffs=[]
    for(let i=0;i<5;i++){
      const a=i/5*Math.PI*2+Math.random()*.7
      const side=.14+.45*Math.random()
      const base=n.clone().multiplyScalar((.06+.2*Math.random())*(.4+.6*k))
        .addScaledVector(t1,Math.cos(a)*side).addScaledVector(t2,Math.sin(a)*side)
      const m=new T.Mesh(blob,dustMat)
      m.renderOrder=-1 // under the additive flash and sparks so the hit stays hot
      root.add(m)
      puffs.push({
        m,base,
        drift:base.clone().multiplyScalar(.8).addScaledVector(n,.08+.24*k),
        size:(.16+.32*k)*(.6+.7*Math.random())
      })
    }

    spawn(root,.45+.15*k,s=>{
      const sc=Math.min(1,s/.4)
      core.scale.setScalar((.1+.42*k)*(.55+.45*ease(sc)))
      core.material.uniforms.fade.value=Math.pow(1-sc,2.4)
      for(const p of sparks){
        const t=Math.min(1,s/p.end)
        if(t>=1){p.m.visible=false;continue}
        const e=ease(t)
        p.m.position.copy(p.dir).multiplyScalar(.04+p.len*.75*e)
        const w=p.w*(1-t*.75)
        p.m.scale.set(w,w,p.len*(.3+.7*(1-t)))
        p.m.material.uniforms.fade.value=(1-t)*(1-t)
      }
      const de=ease(s)
      for(const p of puffs){
        p.m.position.copy(p.base).multiplyScalar(.55+.45*de).addScaledVector(p.drift,de*s)
        p.m.scale.setScalar(p.size*(.3+.95*de))
      }
      dustMat.uniforms.fade.value=.38*k*Math.pow(1-s,1.4)*(1-Math.pow(1-s,12))
    })
  }

  // White centre, amber breakup and smoke from the damaged pack in the
  // supplied flight clip at 1:58–2:01. Keep particles in world space.
  const embers=new T.Group()
  const fire=flame([1.7,.36,.035]), hot=flame([2,1.4,.5])
  const soot=soft([.14,.11,.13])
  soot.uniforms.fade.value=.24
  const particles=Array.from({length:48},(_,i)=>{
    const mesh=new T.Mesh(blob,i%3===0?soot:i%3===1?fire:hot)
    mesh.visible=false
    embers.add(mesh)
    return {mesh,v:new T.Vector3(),age:Infinity,life:0,size:0}
  })
  scene.add(embers)
  // At 1:33 the flash precedes the dark fragments. At 2:01 the hot
  // centre expands and breaks into separate glowing pieces.
  const shard=new T.BoxGeometry(1,1,1)
  function rupture(point,velocity){
    const root=new T.Group()
    scene.add(root)
    root.position.copy(point)
    const core=new T.Mesh(blob,soft([2.6,2.2,1.6],true))
    const halo=new T.Mesh(blob,flame([2,.48,.04]))
    root.add(core,halo)
    const metal=new T.MeshBasicMaterial({color:0x181526})
    const sparks=material(TRAIL,SPARK[0],SPARK[1])
    const pieces=Array.from({length:40},(_,i)=>{
      const chip=i%3===0
      const m=new T.Mesh(chip?shard:rod,chip?metal:sparks)
      const dir=new T.Vector3().randomDirection()
      const speed=chip?3+Math.random()*5:6+Math.random()*12
      m.quaternion.setFromUnitVectors(Z,dir)
      root.add(m)
      return {m,chip,v:dir.multiplyScalar(speed).addScaledVector(velocity,.3),size:.55+Math.random()*.65}
    })
    const lifetime=1.15
    spawn(root,lifetime,s=>{
      const t=s*lifetime
      root.position.copy(point).addScaledVector(velocity,.22*t)
      core.scale.setScalar(.12+.95*ease(Math.min(1,t/.24)))
      halo.scale.setScalar(.25+1.5*ease(Math.min(1,t/.35)))
      core.material.uniforms.fade.value=2*Math.max(0,1-t/.38)**2
      halo.material.uniforms.fade.value=1.15*Math.max(0,1-t/.65)**2
      sparks.uniforms.fade.value=Math.max(0,1-t/.56)
      for(const {m,chip,v,size} of pieces){
        m.position.copy(v).multiplyScalar(t/(1+1.7*t))
        m.position.y+=t*(chip?1.8-6*t:1-3*t)
        if(chip){
          m.rotation.set(t*12*size,t*19,t*9)
          m.scale.set(.076,.032,.14).multiplyScalar(size*(1-s*s))
        }else m.scale.set(.012,.012,.58).multiplyScalar(size*Math.max(0,1-t/.56))
      }
    })
  }
  let cursor=0, carry=0
  function pack(point,velocity,risk,dt){
    const blast=risk.exploded
    if(blast) rupture(point,velocity)
    carry+=blast?48:risk.burning?dt*90:risk.damage===1?dt*10:0
    while(carry>=1){
      carry--
      const p=particles[cursor++%particles.length]
      const smoke=p.mesh.material===soot
      if(!blast&&!risk.burning&&!smoke) continue
      p.mesh.position.copy(point)
      p.mesh.rotation.set(cursor*1.7,cursor*2.3,cursor*.7)
      p.age=0
      p.life=(.75+Math.random()*.5)*(blast?smoke?1.2:.48:smoke?.62:.19)
      const size=blast?(smoke?.66:.23):smoke?.23:p.mesh.material===hot?.115:.18
      p.size=(.7+Math.random()*.55)*size
      p.v.randomDirection().multiplyScalar(blast?.8+Math.random()*2.1:.45)
      p.v.y+=smoke?1.5:1.25
      p.v.addScaledVector(velocity,blast?.48:.68)
    }
    for(const p of particles){
      p.age+=dt
      p.mesh.visible=p.age<p.life
      if(!p.mesh.visible) continue
      const f=p.age/p.life
      p.mesh.position.addScaledVector(p.v,dt)
      const radius=p.size*(.42+Math.sin(f*3.14))*(1-f)
      p.mesh.scale.setScalar(radius)
      if(p.mesh.material!==soot&&p.life<.3) p.mesh.scale.y*=1.8
    }
  }

  function step(dt){
    for(let i=live.length-1;i>=0;i--){
      const e=live[i]
      e.age+=dt
      const s=Math.min(1,e.age/e.life)
      e.tick(s)
      if(s>=1){
        kill(e)
        live.splice(i,1)
      }
    }
  }

  // Drop every live effect at once, e.g. after teleporting or restarting.
  function reset(){
    for(const p of particles){p.mesh.visible=false;p.age=Infinity}
    carry=0
    for(const e of live) kill(e)
    live.length=0
  }

  return {ring,impact,liftOff,pack,step,reset}
}
