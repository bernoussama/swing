import * as T from 'three'
import { makeRenderer, makeStage } from '../src/render/index.js'
import { island } from './flight-map.js'
import { navigation } from './navigation.js'
import { MAP_KEY } from '../src/game/routes/plot.js'
import { suit } from './suit.js'
import { animator } from './poses.js'
import { flightMotor, defaults as flight } from './motor.js'
import { flightHud } from './hud.js'
import { tuning, levels, boostStatus } from './momentum.js'
import { checkpoints } from './checkpoints.js'
import { editor } from './editor.js'
import { works } from './works.js'
import { intercept, targetMarker } from './intercept.js'
import { movement, spinTime } from './motion.js'
import { wake } from './wake.js'
import { flightSound } from './sound.js'
import { riskTuning } from './risk.js'
import { effects } from './effects.js'
import sundown from '../art/sundown.webp?url'
import east from '../art/east.webp?url'
import mural from '../art/flight.webp?url'
import {track as trackEvent} from './umami.js'

const world=island?import('../src/island/index.js'):import('../src/world.js')

// Phase 1 flight playground: the game's city and renderer, the Peregrine suit,
// the flight motor and a follow camera. T opens the debug panel.

const find=selector=>document.querySelector(selector)
const drawHud=flightHud()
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
  ['volume','Flight volume',.38,0,1,.01,'Audio'],
  ...riskTuning.map(row=>[...row,'Damage and near misses']),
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
  ['repeatWindup','Repeat boost windup (s)',.08,.02,.22,.01,'Burst'],
  ['ringSize','Ring size (m)',2.6,.5,8,.1,'Burst'],
  ['ringLife','Ring life (s)',.38,.1,3,.02,'Burst'],
  ['spinTime','Spin duration (s)',spinTime,.2,1.6,.05,'Spin'],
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
  ['fallLean','Free fall pitch (°)',68,35,90,1,'Body'],
  ['fallSpread','Free fall arm spread (°)',64,30,85,1,'Body'],
  ['fastLean','Fast cruise pitch (°)',82,45,90,1,'Body'],
  ['brakeSpread','Brake arm flare (°)',60,25,72,1,'Body'],
  ['cruiseLean','Slow cruise pitch (°)',30,10,85,1,'Body'],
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
const level=find('select[name=level]')
function difficulty(){
  Object.assign(settings,levels[level.value])
  find('#level').textContent='L · '+level.value
  for(const name of ['capacity','regen','heating','heatReset','cooling','cutCooling']){
    const enabled=name==='capacity'||name==='regen'?settings.battery:settings.heatEnabled
    find('form').elements[name].parentElement.hidden=!enabled
  }
}
difficulty()
level.onchange=()=>{level.blur();difficulty();restart()}
find('#level').onclick=()=>{
  level.selectedIndex=(level.selectedIndex+1)%level.length
  level.onchange()
}
find('#defaults').onclick=()=>{
  const prior=level.value
  find('form').reset()
  for(const slider of find('form').elements) slider.oninput?.()
  if(prior!==level.value) level.onchange()
}
const panel=find('#panel')
function toggle(){
  panel.hidden=!panel.hidden
  if(!panel.hidden){
    cancelDrift()
    document.exitPointerLock?.()
  }
}
find('#close').onclick=toggle

// Keyboard and mouse. The view turns with pointer lock, or by dragging.
const sound=flightSound()
addEventListener('pointerdown',sound.unlock)
addEventListener('keydown',sound.unlock)
document.addEventListener('visibilitychange',()=>{if(document.hidden) sound.quiet()})
const held=new Set()
const guide=document.querySelector('#guidebook')
find('#help').onclick=()=>{
  held.clear()
  dragging=false
  motion?.cancel()
  document.exitPointerLock?.()
  sound.quiet()
  guide.showModal()
}
const stats=find('#stats')
const missions=['Intercept','Checkpoints','Free flight']
let momentum=true, mission=missions[0]
const classicKeys=find('#keys').textContent
function controls(){
  find('#switch').textContent=momentum?'M · Momentum':'M · Classic'
  find('#difficulty').hidden=find('#level').hidden=find('#mission').hidden=!momentum
  find('#mission').textContent='J · '+mission
  find('#keys').textContent=momentum?
    'W thrust · Hold right mouse / V to cut thrust · A/D strafe · S reverse · Space climb · C dive · X hover · Shift boost · Click / F spin · R retry':classicKeys
  find('#edit').hidden=!momentum
  const made=momentum&&edit.path(mission)
  hunt.reset(momentum&&mission==='Intercept',mission==='Intercept'?made:null)
  race.reset(momentum&&mission==='Checkpoints',level.value,made)
}
let cancelExit=false
function cancelDrift(){
  held.delete('MouseRight')
  held.delete('KeyV')
  cancelExit=true
}
let yaw=0, pitch=0, dragging=false, classicShiftAt=-1e9, motion
addEventListener('keydown',e=>{
  if(guide.open||!motion) return
  if(e.code==='F3'){
    e.preventDefault()
    if(!e.repeat) stats.hidden=!stats.hidden
    return
  }
  // A focused slider keeps its own arrow keys. Every other key flies.
  if(e.target===level) return
  if(e.target.tagName==='INPUT'){
    if(/^(Arrow|Home|End|Page)/.test(e.code)) return
    e.target.blur()
  }
  const key=e.code
  if(!motion||edit.active) return
  if(key===MAP_KEY&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    if(!e.repeat) maps.toggle()
    return
  }
  if(maps.open) return
  if(/^Shift/.test(key)&&!e.repeat){
    if(!momentum) classicShiftAt=performance.now()
    const input=read()
    if(!momentum||boostStatus(motor,input,settings)==='Ready') motion.prepare(input)
  }
  if(key==='KeyM'&&!e.repeat) find('#switch').click()
  if(key==='KeyP'&&momentum&&!e.repeat) return find('#edit').click()
  if(key==='KeyL'&&momentum&&!e.repeat) find('#level').click()
  if(key==='KeyJ'&&momentum&&!e.repeat) find('#mission').click()
  if(key==='KeyF'&&!e.repeat) motion.spin()
  if(key==='KeyH'&&!e.repeat) find('#hudToggle').click()
  if(key==='KeyT'&&!e.repeat) toggle()
  if(key==='KeyR'&&!e.repeat) restart()
  held.add(key)
  if(key==='Space') e.preventDefault()
})
addEventListener('keyup',e=>held.delete(e.code))
addEventListener('blur',()=>{
  held.clear()
  cancelDrift()
  motion?.cancel()
  dragging=false
})
// The first left click also captures the mouse for steering.
canvas.addEventListener('contextmenu',e=>e.preventDefault())
addEventListener('mouseup',e=>{if(e.button===2) held.delete('MouseRight')})
document.addEventListener('pointerlockchange',()=>{
  if(!document.pointerLockElement) cancelDrift()
})
canvas.addEventListener('mousedown',e=>{
  if(e.button===2&&momentum&&panel.hidden) held.add('MouseRight')
  if(e.button!==0||!panel.hidden||!motion) return
  motion.spin()
  if(document.pointerLockElement!==canvas) canvas.requestPointerLock?.()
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
    drift:momentum&&(held.has('MouseRight')||held.has('KeyV')),cancelDrift:cancelExit,
    momentum, hover:momentum&&held.has('KeyX'),
    x:axis('KeyD','KeyA'), z:axis('KeyW','KeyS'),
    lift:(held.has('Space')?1:0)-(held.has('KeyC')||held.has('ControlLeft')?1:0),
    boost:(held.has('ShiftLeft')||held.has('ShiftRight'))&&
      (momentum ? !motion.winding : performance.now()-classicShiftAt>=settings.windup*1000), yaw, pitch
  }
}

const loading=find('#loading')
const mapButton=find('#map')
mapButton.textContent=island?'Sunset City':'Manhattan'
mapButton.onclick=()=>{
  const url=new URL(location.href)
  const next=island?'sunset':'manhattan'
  url.searchParams.set('map',next)
  trackEvent('city',{city:next})
  location.assign(url)
}
loading.querySelector('span').textContent='Building '+(island?'Manhattan':'Sunset City')
function progress(n){
  const bar=loading.querySelector('progress')
  bar.value=Math.max(bar.value,Math.round(n*100))
  loading.querySelector('b').textContent=bar.value+'%'
}

const sky=new T.Texture(), art={east:new T.Texture(),flight:new T.Texture()}
const paintings=Promise.all([painting(sundown,sky),painting(east,art.east),painting(mural,art.flight)])
const ctx=makeStage(makeRenderer(canvas),{sky,art})
function fit(){ctx.resize(canvas.clientWidth*Math.min(2,devicePixelRatio),canvas.clientHeight*Math.min(2,devicePixelRatio))}
fit()
addEventListener('resize',fit)
ctx.openPierExit=!island
const city=island?(await world).island:(await world).city
await city(ctx,async n=>{
  progress(.9*n)
  if(n===1) await paintings
})
if(!island) works(ctx)
const motor=flightMotor(ctx)
const {u,scene,camera}=ctx

// The suit shares the city's sun, shadows and night, and draws as the actor.
const carrier=new T.Group()
scene.add(carrier)
loading.querySelector('span').textContent='Preparing flight suit'
const rig=await suit(scene,u)
progress(.98)
carrier.add(rig.root)
const track=targetMarker(find('#marker'))
const race=checkpoints(ctx,motor,track)
const hunt=intercept(scene,rig,motor,settings,track)
find('#switch').onclick=()=>{momentum=!momentum;restart();trackEvent('mode',session())}
find('#mission').onclick=()=>{mission=missions[(missions.indexOf(mission)+1)%missions.length];restart();trackEvent('mission',session())}
find('#tune').onclick=toggle
// The animator reads `look`: the tuned settings with jet length following thrust.
const look={...settings}
const pose=animator(rig,look)
const fx=effects(scene)
const packBone=rig.table.bones[rig.table.index.spine_03]
const origin=rig.table.joint('spine_03')
const packOffset=new T.Vector3(0,(1320-origin.y)*.001,(-164-origin.z)*.001)
const packPoint=new T.Vector3()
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
const edit=editor(ctx,motor,actor,(p,heading,dt,first)=>{
  carrier.position.copy(p).y+=1
  carrier.rotation.set(0,Math.PI+heading,0)
  Object.assign(look,settings)
  pose('Hover',t,dt,first,{pitch:0,speed:0})
},name=>{mission=name;restart();trackEvent('mission',session())},(name,action)=>{
  trackEvent('maker',{...session(),action,mission:name})
})
const maps=navigation(ctx,motor,race,hunt,edit,()=>{
  held.clear()
  dragging=false
  motion.cancel()
  sound.quiet()
  panel.hidden=true
  document.exitPointerLock?.()
},([x,y,z])=>{
  const heading=yaw
  mission='Free flight'
  restart()
  trackEvent('mission',session())
  motor.position.set(x,y+2.4,z)
  carrier.position.copy(motor.position)
  yaw=heading
})
find('#edit').onclick=()=>{
  held.clear()
  panel.hidden=true
  document.exitPointerLock?.()
  hunt.reset(false)
  race.reset(false)
  fx.reset()
  trails.reset()
  sound.quiet()
  rig.showPack(true)
  const made=mission==='Intercept'?'Intercept':'Checkpoints'
  trackEvent('maker',{...session(),action:'open',mission:made})
  edit.open(made,yaw,pitch)
}
ctx.prime()
loading.querySelector('span').textContent='Starting flight'
progress(1)

const target=new T.Vector3(), desired=new T.Vector3(), view=new T.Vector3()
let t=0, previous=performance.now(), mode='Hover'
let kick=0, chase=0, fresh=true
let reportedOutcome=''
let runLive=false
const cityName=island?'manhattan':'sunset'
function seconds(value){
  return Math.round((Number(value)||0)*100)/100
}
function courseName(){
  if(!momentum) return 'Classic'
  if(mission==='Free flight') return 'Free flight'
  if(edit.path(mission)) return 'Custom'
  if(mission==='Checkpoints') return island?'Island Run':'Summit Run'
  return island?'Midtown':'Waterfront'
}
function session(){
  return {
    city:cityName,
    mode:momentum?'Momentum':'Classic',
    mission:momentum?mission:'Classic',
    level:level.value,
    course:courseName(),
    custom:!!(momentum&&edit.path(mission))
  }
}
function runStats(){
  if(momentum&&mission==='Intercept') return {time:seconds(hunt.elapsed)}
  if(momentum&&mission==='Checkpoints'&&race.run){
    const total=race.run.course.length
    const reached=race.run.state==='done'?total:race.run.mark
    const time=race.run.state==='done'&&race.run.splits.length?race.run.splits.at(-1)/100:race.run.elapsed
    return {time:seconds(time),reached,total}
  }
  return {}
}
function runLabel(result,stats){
  const current=session()
  const parts=[current.city,current.mode,current.mission,current.course,current.level]
  if(current.custom) parts.push('custom')
  if(result) parts.push(result)
  if(stats.time!=null) parts.push(stats.time+'s')
  if(stats.reached!=null) parts.push(stats.reached+'/'+stats.total)
  return parts.join(' · ')
}
function reportOutcome(result){
  if(reportedOutcome===mission) return
  reportedOutcome=mission
  const stats=runStats()
  trackEvent('mission-outcome',{...session(),result,...stats,run:runLabel(result,stats)})
}
const sole=new T.Vector3()
const down=new T.Vector3(0,-1,0), mid=new T.Vector3()
function restart(){
  if(runLive&&!reportedOutcome) reportOutcome('retry')
  motor.reset()
  const made=momentum&&edit.path(mission)
  if(made) motor.position.copy(made.start)
  carrier.position.copy(motor.position)
  controls()
  trails.reset()
  fx.reset()
  ctx.look.cut()
  motion=movement(motor,settings)
  yaw=0;pitch=0;kick=0;chase=0;fresh=true
  if(made){
    const first=made.orbs[0], p=motor.position
    yaw=Math.atan2(first.x-p.x,p.z-first.z)
    pitch=T.MathUtils.clamp(Math.atan2(first.y-p.y,Math.hypot(first.x-p.x,first.z-p.z)),-1.4,1.4)
  }else if(momentum&&mission==='Checkpoints'){
    const first=race.target
    yaw=Math.atan2(first.x-motor.position.x,motor.position.z-first.z)
    pitch=island?-1.33:-1.12
  }
  held.clear()
  reportedOutcome=''
  runLive=true
}

const readout=find('#readout')
let sampleStart,frames=0,fps='—'
document.addEventListener('visibilitychange',()=>{sampleStart=undefined})
function measure(now){
  // Use real frame intervals, not the physics timestep capped at 100 ms.
  if(sampleStart===undefined){
    sampleStart=now
    frames=0
    return
  }
  frames++
  const elapsed=now-sampleStart
  if(elapsed<500) return
  const ms=elapsed/frames
  fps=Math.round(1000/ms)
  sampleStart=now
  frames=0
  if(stats.hidden) return
  const {calls,triangles}=ctx.renderer.info.render
  find('#fps').textContent=fps
  find('#frameTime').textContent=ms.toFixed(1)+' ms'
  find('#calls').textContent=calls.toLocaleString()
  find('#triangles').textContent=triangles.toLocaleString()
  find('#gpu').textContent=Math.round(ctx.held().total/1048576)+' MiB'
}
function show(input,move){
  const v=motor.travel
  drawHud(momentum,motor,input,move,settings)
  if(readout.hidden) return
  readout.innerHTML=[
    ['Mode',mode],['Speed',v.length().toFixed(1)+' m/s'],['Level',Math.hypot(v.x,v.z).toFixed(1)+' m/s'],
    ['Vertical',v.y.toFixed(1)+' m/s'],['Altitude',(motor.position.y+19.2-.9).toFixed(1)+' m'],
    ['Impact',(move.hitAge<1?move.hitSpeed:0).toFixed(1)+' m/s'],['Surge',motor.surge.length().toFixed(1)+' m/s'],['Thrust',Math.round(motor.thrust*100)+'%'],['Energy','∞'],['FPS',fps]
  ].map(([k,value])=>k+'<b>'+value+'</b>').join('<br>')
}

function frame(now){
  requestAnimationFrame(frame)
  const dt=Math.min(.1,(now-previous)/1000)
  previous=now
  if(!dt) return
  if(edit.active||maps.open||guide.open) sampleStart=undefined
  if(guide.open) return
  if(edit.active) return edit.frame(dt)
  if(maps.open) return maps.update(t,dt,actor)
  t+=dt
  const input=read()
  const move=motion.step(dt,input)
  cancelExit=false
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
  const boosting=momentum?motor.thrust===1:input.boost&&mode!=='Windup'
  const powered=!motor.drifting&&!motor.empty&&(motor.thrust>0||firing)
  const jet=!powered?0:boosting||firing?settings.boostJet:
    input.z||input.x||input.lift>0?settings.cruiseJet:settings.idleJet
  Object.assign(look,settings,{power:settings.power*jet})
  rig.showPack(move.risk.damage<1)
  if(move.risk.burning||move.risk.damage===1) look.pack=0
  const pace=Math.min(1,motor.travel.length()/settings.boostSpeed)
  move.speed=pace
  move.glow=settings.glow
  const base=mode==='Land'?'Land':move.prone>.38?'Boost':'Hover'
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
  if(momentum&&mission!=='Free flight'){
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
  const emission=powered&&settings.trail>0?T.MathUtils.smoothstep(pace,.27,.95)*settings.power:0
  trails.step(dt,nozzles,emission,settings.trail,move)
  fx.pack(packBone.localToWorld(packPoint.copy(packOffset)),motor.travel,move.risk,dt)
  sound.step(move,motor,settings.volume)
  fx.step(dt)
  u.focus.value=camera.position.distanceTo(motor.position)
  u.vision.value=pace
  u.wind.value=Math.min(1,.5+.3*u.vision.value)

  if(momentum&&mission==='Checkpoints') race.step(dt,camera)
  else hunt.step(dt,camera)
  if(momentum&&mission==='Intercept'&&hunt.caught) reportOutcome('complete')
  if(momentum&&mission==='Checkpoints'&&race.run?.state==='done') reportOutcome('complete')
  if(move.risk.damage===1) reportOutcome('wrecked')
  ctx.render(t,dt,motor.position,actor)
  measure(now)
  show(input,move)
  maps.draw(t,dt)
}
restart()
trackEvent('flight-start',session())
level.onchange=()=>{level.blur();difficulty();restart();trackEvent('difficulty',session())}
await new Promise(requestAnimationFrame)
frame(performance.now())
progress(1)
