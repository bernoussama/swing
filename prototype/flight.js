import * as T from 'three'
import { makeStage } from '../src/render/index.js'
import { city } from '../src/world.js'
import { suit } from './suit.js'
import { animator } from './poses.js'
import { flightMotor, defaults as flight } from './motor.js'
import { tuning } from './momentum.js'
import { intercept } from './intercept.js'
import { movement } from './motion.js'
import { wake } from './wake.js'
import { effects } from './effects.js'
import sundown from '../art/sundown.webp?url'
import east from '../art/east.webp?url'
import mural from '../art/flight.webp?url'

// Phase 1 flight playground: the game's city and renderer, the Peregrine suit,
// the flight motor and a follow camera. T opens the debug panel.

const find=selector=>document.querySelector(selector)
const canvas=find('#scene')

// The paintings normally arrive in the scene pack. Decode them the same way.
async function painting(url,map){
  const blob=await (await fetch(url)).blob()
  map.image=await createImageBitmap(blob,{imageOrientation:'flipY',colorSpaceConversion:'none',premultiplyAlpha:'none'})
  map.flipY=false
  map.colorSpace=T.NoColorSpace
  map.needsUpdate=true
}

// Every tunable constant: [key, label, default, min, max, step, group].
const fields=[
  ...tuning.map(row=>[...row,'Momentum']),
  ['droneSpeed','Drone speed (m/s)',80,15,110,1,'Intercept'],
  ['capture','Catch radius (m)',10,3,25,1,'Intercept'],
  ['speed','Cruise speed (m/s)',flight.speed,4,60,1,'Flight'],
  ['boostSpeed','Boost speed (m/s)',flight.boostSpeed,10,150,1,'Flight'],
  ['climb','Climb rate (m/s)',flight.climb,2,40,1,'Flight'],
  ['accel','Acceleration',flight.accel,.5,15,.1,'Flight'],
  ['brake','Hover settle',flight.brake,.3,15,.1,'Flight'],
  ['vectoring','Ascent steering',.58,.1,1,.01,'Flight'],
  ['burstSpeed','Burst speed (m/s)',45,10,120,1,'Burst'],
  ['surgeDecay','Burst fade',flight.surgeDecay,.5,10,.1,'Burst'],
  ['ignition','Vertical ignition (s)',.42,.15,.8,.01,'Burst'],
  ['windup','Launch windup (s)',.22,.05,.45,.01,'Burst'],
  ['ringSize','Ring size (m)',2.6,.5,8,.1,'Burst'],
  ['ringLife','Ring life (s)',.38,.1,3,.02,'Burst'],
  ['range','Blast range (m)',120,20,400,5,'Blast'],
  ['aimHold','Blast arm hold (s)',.35,.1,1,.05,'Blast'],
  ['distance','Hover distance',3.9,2,16,.1,'Camera'],
  ['chase','Cruise distance',6.3,3,13,.1,'Camera'],
  ['height','Height',.52,-1,4,.05,'Camera'],
  ['fov','Field of view',50,30,90,1,'Camera'],
  ['sensitivity','Mouse sensitivity',.0022,.0005,.006,.0001,'Camera'],
  ['fovKick','Burst FOV kick',18,0,40,1,'Camera'],
  ['fovSpeed','Speed FOV',13,0,25,1,'Camera'],
  ['riseDistance','Climb distance',3.5,2.5,7,.1,'Camera'],
  ['sky','Climb view (°)',32,0,60,1,'Camera'],
  ['roll','Camera roll',.35,0,1,.01,'Camera'],
  ['stopTime','Air brake (s)',.68,.25,1.4,.01,'Body'],
  ['articulation','Body follow-through',1,0,1.5,.05,'Body'],
  ['knee','Knee lift (°)',74,0,95,1,'Body'],
  ['lean','Side lean (°)',56,0,80,1,'Body'],
  ['hipLag','Hip counter-lean',.56,0,1,.01,'Body'],
  ['reach','Outside arm (°)',51,0,70,1,'Body'],
  ['bank','Bank angle',46,0,70,1,'Body'],
  ['turn','Body turn rate',10,1,20,.5,'Body'],
  ['cruiseLean','Cruise pitch (°)',30,10,85,1,'Body'],
  ['boost','Boost pitch',86,35,100,1,'Body'],
  ['dive','Dive pitch',145,100,180,1,'Body'],
  ['spread','Hover arm angle',14,8,70,1,'Body'],
  ['bob','Hover amplitude',.045,0,.2,.005,'Body'],
  ['response','Pose response',10,1,14,.5,'Body'],
  ['anticipation','Brace ahead (s)',.16,0,.3,.01,'Contact'],
  ['recovery','Recovery time (s)',.65,.3,1.4,.05,'Contact'],
  ['recoil','Recoil (°)',29,0,45,1,'Contact'],
  ['shake','Camera impact',.65,0,1.5,.05,'Contact'],
  ['sparks','Impact effects',1,0,1.5,.05,'Contact'],
  ['rush','Speed lines',.55,0,1,.05,'Jets'],
  ['wash','Launch vapor',1,0,1.5,.05,'Jets'],
  ['pack','Back thrust',.67,0,1.5,.05,'Jets'],
  ['palm','Palm thrust',.85,0,1.5,.05,'Jets'],
  ['glow','Exhaust glow',1,0,2,.05,'Jets'],
  ['trail','Trail duration (s)',0,0,.45,.01,'Jets'],
  ['idleJet','Hover jet power',.85,.25,1.5,.05,'Jets'],
  ['cruiseJet','W jet power',1.1,.3,2,.05,'Jets'],
  ['boostJet','Boost jet power',1.6,.5,2.5,.05,'Jets'],
  ['power','Jet length',1,0,2,.05,'Jets'],
  ['width','Jet width',1,.25,2,.05,'Jets'],
  ['hands','Hand size',1,.6,1.6,.01,'Suit'],
  ['feet','Boot size',1,.65,1.5,.01,'Suit'],
  ['legs','Leg length',1,.8,1.2,.01,'Suit']
]
const settings={}
let group
for(const [key,title,value,min,max,step,section] of fields){
  if(section!==group){
    group=section
    find('form').insertAdjacentHTML('beforeend','<h3>'+section+'</h3>')
  }
  const label=document.createElement('label')
  label.innerHTML=title+'<output></output><input type="range">'
  const slider=label.querySelector('input')
  Object.assign(slider,{min,max,step,defaultValue:value,name:key})
  slider.oninput=()=>{
    settings[key]=slider.valueAsNumber
    label.querySelector('output').value=slider.value
  }
  slider.oninput()
  find('form').append(label)
}
find('#defaults').onclick=()=>{
  find('form').reset()
  for(const slider of find('form').elements) slider.oninput?.()
}
const panel=find('#panel')
function toggle(){
  panel.hidden=!panel.hidden
  if(!panel.hidden) document.exitPointerLock?.()
}
find('#close').onclick=toggle

// Keyboard and mouse. The view turns with pointer lock, or by dragging.
const held=new Set()
let momentum=true, mission=true
const classicKeys=find('#keys').textContent
function controls(){
  find('#switch').textContent=momentum?'M · Momentum':'M · Classic'
  find('#mission').hidden=!momentum
  find('#mission').textContent=mission?'J · Intercept':'J · Free flight'
  find('#keys').textContent=momentum?
    'Mouse steer · W thrust · Release to hover · A/D strafe · S brake · Space climb · C dive · X hover · Shift burst / boost · F blast · R retry':classicKeys
  hunt.reset(momentum&&mission)
}
let yaw=0, pitch=0, dragging=false, shiftAt=-1e9, blasts=0, motion
addEventListener('keydown',e=>{
  // A focused slider keeps its own arrow keys. Every other key flies.
  if(e.target.tagName==='INPUT'){
    if(/^(Arrow|Home|End|Page)/.test(e.code)) return
    e.target.blur()
  }
  const key=e.code
  if(!motion) return
  if(/^Shift/.test(key)&&!e.repeat){
    shiftAt=performance.now()
    motion.prepare(read())
  }
  if(key==='KeyM'&&!e.repeat) find('#switch').click()
  if(key==='KeyJ'&&momentum&&!e.repeat) find('#mission').click()
  if(key==='KeyF'&&!e.repeat) blasts++
  if(key==='KeyT'&&!e.repeat) toggle()
  if(key==='KeyR'&&!e.repeat) restart()
  held.add(key)
  if(key==='Space') e.preventDefault()
})
addEventListener('keyup',e=>held.delete(e.code))
addEventListener('blur',()=>{
  held.clear()
  motion?.cancel()
  dragging=false
})
// With the pointer locked a click fires the palm blast; otherwise it locks the pointer.
canvas.addEventListener('mousedown',e=>{
  if(e.button!==0) return
  if(document.pointerLockElement===canvas) blasts++
  else if(panel.hidden) canvas.requestPointerLock?.()
})
canvas.addEventListener('pointerdown',()=>{dragging=true})
addEventListener('pointerup',()=>{dragging=false})
addEventListener('mousemove',e=>{
  if(document.pointerLockElement!==canvas&&!dragging) return
  yaw+=e.movementX*settings.sensitivity
  pitch=T.MathUtils.clamp(pitch-e.movementY*settings.sensitivity,-1.4,1.4)
})
const axis=(plus,minus)=>(held.has(plus)?1:0)-(held.has(minus)?1:0)
function read(){
  return {
    momentum, hover:momentum&&held.has('KeyX'),
    x:axis('KeyD','KeyA'), z:axis('KeyW','KeyS'),
    lift:(held.has('Space')?1:0)-(held.has('KeyC')||held.has('ControlLeft')?1:0),
    boost:(held.has('ShiftLeft')||held.has('ShiftRight'))&&performance.now()-shiftAt>=settings.windup*1000, yaw, pitch
  }
}

const loading=find('#loading')
function progress(n){loading.querySelector('b').textContent=Math.round(n*100)+'%'}

const sky=new T.Texture(), art={east:new T.Texture(),flight:new T.Texture()}
const paintings=Promise.all([painting(sundown,sky),painting(east,art.east),painting(mural,art.flight)])
const ctx=makeStage(canvas,{sky,art})
function fit(){ctx.resize(canvas.clientWidth*Math.min(2,devicePixelRatio),canvas.clientHeight*Math.min(2,devicePixelRatio))}
fit()
addEventListener('resize',fit)
await city(ctx,async n=>{
  progress(.9*n)
  if(n===1) await paintings
})
const motor=flightMotor(ctx)
const {u,scene,camera}=ctx

// The suit shares the city's sun, shadows and night, and draws as the actor.
const carrier=new T.Group()
scene.add(carrier)
const rig=await suit(scene,u)
carrier.add(rig.root)
const hunt=intercept(scene,rig,motor,settings)
find('#switch').onclick=()=>{momentum=!momentum;restart()}
find('#mission').onclick=()=>{mission=!mission;restart()}
find('#tune').onclick=toggle
controls()
// The animator reads `look`: the tuned settings with jet length following thrust.
const look={...settings}
const pose=animator(rig,look)
const fx=effects(scene)
const trails=wake(scene), nozzles=[new T.Vector3(),new T.Vector3()]

// What the renderer and the city's effects read about the player.
const action={mode:'air',age:0,velocity:motor.travel,hand:0,impact:0,dive:false,anchor:null,
  water:false,splash:false,splashAge:Infinity}
const actor={root:carrier,feet:[new T.Vector3(),new T.Vector3()],wrists:[new T.Vector3(),new T.Vector3()],
  eyes:new T.Vector3(),action,wallContacts:null}
ctx.look.auto(false)
ctx.actor=actor
ctx.action=action
motion=movement(motor,settings)
ctx.prime()
progress(1)
loading.hidden=true

const target=new T.Vector3(), desired=new T.Vector3(), view=new T.Vector3()
let t=0, previous=performance.now(), mode='Hover', fps=60
let aimAge=Infinity, kick=0, chase=0, fresh=true
const sole=new T.Vector3()
const aim=new T.Vector3(), aimFrom=new T.Vector3(), mid=new T.Vector3()
function restart(){
  motor.reset()
  controls()
  trails.reset()
  fx.reset()
  ctx.look.cut()
  motion=movement(motor,settings)
  yaw=0;pitch=0;aimAge=Infinity;kick=0;blasts=0;chase=0;fresh=true
  held.clear()
}

// Aim one arm at a world point: upper arm and forearm straight along the
// aim, the palm facing it with the fingers up. Uses the animator's rest
// frames (limb.rest), in the same root-space convention as poses.js.
const down=new T.Vector3(0,-1,0), q=new T.Quaternion(), rootQ=new T.Quaternion()
const basis=new T.Matrix4(), bx=new T.Vector3(), by=new T.Vector3(), bz=new T.Vector3()
function point(limb,at,weight){
  if(weight<=0) return
  const {arm,elbow,hand,rest}=limb
  rig.root.getWorldQuaternion(rootQ).invert()
  arm.getWorldPosition(bx)
  const dir=at.clone().sub(bx).normalize().applyQuaternion(rootQ)
  const upper=new T.Quaternion().setFromUnitVectors(down,dir)
  // Palm frame: -Y (palm normal) to the target, +Z (fingers) up.
  by.copy(dir).negate()
  bz.set(0,1,0).applyQuaternion(rootQ).addScaledVector(dir,-bz.dot(dir)).normalize()
  bx.crossVectors(by,bz)
  const palm=new T.Quaternion().setFromRotationMatrix(basis.makeBasis(bx,by,bz)).multiply(rest.hand)
  const fore=upper.clone().multiply(rest.elbow)
  q.copy(upper).multiply(rest.arm)
  arm.quaternion.slerp(q,weight)
  q.copy(arm.quaternion).invert().multiply(fore)
  elbow.quaternion.slerp(q,weight)
  q.copy(fore).invert().multiply(palm)
  hand.quaternion.slerp(q,weight)
}

const readout=find('#readout')
function show(move){
  const v=motor.travel
  const percent=n=>Math.round(n*100)+'%'
  readout.innerHTML=(momentum?[
    ['Flight',mode],['Speed',v.length().toFixed(1)+' m/s'],
    ['Vertical',v.y.toFixed(1)+' m/s'],['Battery',motor.empty?'Charging':percent(motor.energy)],
    ['Heat',motor.hot?'Cooling':percent(motor.heat)]
  ]:[
    ['Mode',mode],['Speed',v.length().toFixed(1)+' m/s'],['Level',Math.hypot(v.x,v.z).toFixed(1)+' m/s'],
    ['Vertical',v.y.toFixed(1)+' m/s'],['Altitude',(motor.position.y+19.2-.9).toFixed(1)+' m'],
    ['Impact',(move.hitAge<1?move.hitSpeed:0).toFixed(1)+' m/s'],['Surge',motor.surge.length().toFixed(1)+' m/s'],['Thrust',Math.round(motor.thrust*100)+'%'],['Energy','∞'],['FPS',Math.round(fps)]
  ]).map(([k,value])=>k+'<b>'+value+'</b>').join('<br>')
}

function frame(now){
  requestAnimationFrame(frame)
  const dt=Math.min(.1,(now-previous)/1000)
  previous=now
  if(!dt) return
  t+=dt
  fps+=(1/dt-fps)*.05
  const input=read()
  const move=motion.step(dt,input)
  const changed=move.mode!==mode
  if(changed) action.age=0
  mode=move.mode
  action.age+=dt
  action.mode=mode==='Land'?'land':'air'
  action.impact=motor.impact?.speed??0
  action.dive=mode==='Dive'
  const rad=T.MathUtils.degToRad
  carrier.position.copy(motor.position)
  // Roll around the flight path before pitching the body forward.
  carrier.rotation.set(0,Math.PI-move.facing,rad(move.bank+move.lateral*settings.lean),'YZX')
  // The eyes lead the turn. The pilot can lag behind the mouse by more
  // than half a turn, so use a continuous side component for the gaze.
  move.lookYaw=60*Math.sin(yaw-move.facing)
  move.lookPitch=T.MathUtils.radToDeg(pitch)
  move.articulation=settings.articulation
  const firing=move.burstAge<.4
  const boosting=momentum?motor.phase==='Boost':input.boost&&mode!=='Windup'
  const powered=motor.thrust>0||firing
  const jet=!powered?0:boosting||firing?settings.boostJet:
    input.z>0||input.x||input.lift>0?settings.cruiseJet:settings.idleJet
  Object.assign(look,settings,{power:settings.power*jet})
  const pace=Math.min(1,motor.travel.length()/settings.boostSpeed)
  move.speed=pace
  move.glow=settings.glow
  const base=mode==='Land'?'Land':move.prone>.38?'Boost':'Hover'
  move.aiming=blasts>0||aimAge<settings.aimHold
  pose(base,t,dt,fresh||changed&&base==='Land',move)
  // Keep the helmet and hands clear while the long flight silhouette folds
  // into the upright collision cylinder. The motor retains the slide path.
  if(move.hitAge<settings.recovery&&move.hit.y<.65){
    const clearance=.62*move.shock+.29*move.brace
    carrier.position.addScaledVector(move.hit,clearance)
  }
  if(mode==='Land'||(motor.grounded&&move.verticalLoad>0)){
    carrier.updateMatrixWorld(true)
    let low=Infinity
    for(const {boot} of rig.limbs){
      low=Math.min(low,boot.localToWorld(sole.set(0,-.096,.05)).y)
    }
    carrier.position.y+=motor.position.y-.9-low
  }
  fresh=false
  // Upstream gives manual look priority. Blending in the velocity heading
  // would reverse the view when the shortest angle wraps at half a turn.
  const heading=yaw
  const elevation=T.MathUtils.lerp(pitch,rad(settings.sky),move.rise)
  view.set(Math.sin(heading)*Math.cos(elevation),Math.sin(elevation),-Math.cos(heading)*Math.cos(elevation))
  if(move.launch) kick=move.dash.y>.96 ? .48 : 1
  chase=T.MathUtils.damp(chase,Math.max(move.prone,move.rise*.58,Math.abs(move.lateral)),5,dt)
  const fov=settings.fov+settings.fovKick*kick+settings.fovSpeed*pace
  kick=T.MathUtils.damp(kick,0,settings.surgeDecay,dt)
  if(Math.abs(camera.fov-fov)>1e-3){camera.fov=fov;camera.updateProjectionMatrix()}
  const followDistance=T.MathUtils.lerp(settings.distance,settings.chase,chase)
  const distance=T.MathUtils.lerp(followDistance,settings.riseDistance,move.rise)
  target.copy(motor.position).y+=settings.height*(.12+.38*chase)-.51*move.rise
  // Keep the sightline to the drone clear of the helmet and backpack.
  if(momentum&&mission){
    const offset=distance*.17
    target.x+=offset*Math.cos(heading)
    target.z+=offset*Math.sin(heading)
  }
  desired.copy(target).addScaledVector(view,-distance).y+=settings.height
  if(ctx.waterAt?.(desired.x,desired.z)) desired.y=Math.max(-21.8,desired.y)
  camera.position.copy(motor.camera(target,desired))
  camera.lookAt(target.addScaledVector(view,10))
  camera.rotateZ(-rad(move.bank)*settings.roll)
  if(move.shock>0){
    const kick=move.shock*settings.shake
    camera.rotateX(.047*kick*Math.cos(move.hitAge*38))
    camera.rotateZ(.024*kick*Math.sin(move.hitAge*43))
  }
  carrier.updateMatrixWorld(true)
  aimAge+=dt
  if(blasts>0){
    blasts=0
    aimAge=0
    camera.getWorldDirection(view)
    const far=motor.reach(camera.position,view,settings.range)
    aim.copy(camera.position).addScaledVector(view,far)
  }
  if(aimAge<settings.aimHold) point(rig.limbs[0],aim,1-Math.max(0,aimAge/settings.aimHold-.7)/.3)
  // Joint positions for the river reflection and contact shading.
  carrier.updateMatrixWorld(true)
  rig.limbs.forEach(({hand,boot},i)=>{
    hand.getWorldPosition(actor.wrists[i])
    boot.getWorldPosition(actor.feet[i])
    boot.localToWorld(nozzles[i].set(0,-.098,.024))
  })
  rig.head.getWorldPosition(actor.eyes)

  if(pace>.45&&settings.rush>0){
    mid.copy(motor.travel).normalize().multiplyScalar(60).add(camera.position)
    ctx.flourish('lines',mid,settings.rush*T.MathUtils.smoothstep(pace,.45,1))
  }
  if(move.hitAge===0 && settings.sparks>0){
    const {point,normal}=motor.impact
    const strength=Math.min(1,move.shock*settings.sparks)
    if(strength>.1) fx.impact(point,normal,strength)
    if(normal.y>.65&&strength>.45) ctx.flourish('impact',point,strength*.36)
  }
  if(move.vent&&settings.wash>0){
    const gap=motor.reach(motor.position,down,4)
    if(gap<4) fx.liftOff(mid.copy(motor.position).addScaledVector(down,gap),settings.wash)
  }
  if(move.launch&&move.dash.y<=.96){
    mid.lerpVectors(actor.feet[0],actor.feet[1],.5)
    fx.ring(mid,move.dash,settings.ringSize,settings.ringLife,carrier)
  }
  if(aimAge===0){
    rig.limbs[0].palm.getWorldPosition(aimFrom)
    fx.beam(aimFrom,aim)
  }
  const emission=settings.trail>0?T.MathUtils.smoothstep(pace,.27,.95)*settings.power:0
  trails.step(dt,nozzles,emission,settings.trail,move)
  fx.step(dt)
  u.focus.value=camera.position.distanceTo(motor.position)
  u.vision.value=pace
  u.wind.value=Math.min(1,.5+.3*u.vision.value)

  hunt.step(dt,camera)
  ctx.render(t,dt,motor.position,actor)
  show(move)
}
requestAnimationFrame(frame)
