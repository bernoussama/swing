import {tuning} from './momentum.js'
import {riskTuning} from './risk.js'
import './dev.css'

// Every tunable constant: [key, label, min, max, step, group].
const fields=[
  ['volume','Flight volume',0,1,.01,'Audio'],
  ...riskTuning.map(row=>[row[0],row[1],...row.slice(3),'Damage and near misses']),
  ...tuning.map(row=>[row[0],row[1],...row.slice(3),'Momentum']),
  ['droneSpeed','Drone speed (m/s)',15,110,1,'Intercept'],
  ['capture','Catch radius (m)',3,25,1,'Intercept'],
  ['speed','Cruise speed (m/s)',4,60,1,'Flight'],
  ['boostSpeed','Boost speed (m/s)',10,150,1,'Flight'],
  ['climb','Climb rate (m/s)',2,40,1,'Flight'],
  ['accel','Acceleration',.5,15,.1,'Flight'],
  ['brake','Hover settle',.3,15,.1,'Flight'],
  ['vectoring','Ascent steering',.1,1,.01,'Flight'],
  ['burstSpeed','Burst speed (m/s)',10,120,1,'Burst'],
  ['surgeDecay','Burst fade',.5,10,.1,'Burst'],
  ['ignition','Vertical ignition (s)',.15,.8,.01,'Burst'],
  ['windup','Launch windup (s)',.05,.45,.01,'Burst'],
  ['repeatWindup','Repeat boost windup (s)',.02,.22,.01,'Burst'],
  ['ringSize','Ring size (m)',.5,8,.1,'Burst'],
  ['ringLife','Ring life (s)',.1,3,.02,'Burst'],
  ['spinTime','Spin duration (s)',.2,1.6,.05,'Spin'],
  ['distance','Hover distance',2,16,.1,'Camera'],
  ['chase','Cruise distance',3,13,.1,'Camera'],
  ['height','Height',-1,4,.05,'Camera'],
  ['fov','Field of view',30,90,1,'Camera'],
  ['sensitivity','Mouse sensitivity',.0005,.006,.0001,'Camera'],
  ['fovKick','Burst FOV kick',0,40,1,'Camera'],
  ['fovSpeed','Speed FOV',0,25,1,'Camera'],
  ['riseDistance','Climb distance',2.5,7,.1,'Camera'],
  ['sky','Climb view (°)',0,60,1,'Camera'],
  ['roll','Camera roll',0,1,.01,'Camera'],
  ['stopTime','Air brake (s)',.25,1.4,.01,'Body'],
  ['articulation','Body follow-through',0,1.5,.05,'Body'],
  ['knee','Knee lift (°)',0,95,1,'Body'],
  ['lean','Side lean (°)',0,80,1,'Body'],
  ['hipLag','Hip counter-lean',0,1,.01,'Body'],
  ['reach','Outside arm (°)',0,70,1,'Body'],
  ['bank','Bank angle',0,70,1,'Body'],
  ['turn','Body turn rate',1,20,.5,'Body'],
  ['fallLean','Free fall pitch (°)',35,90,1,'Body'],
  ['fallSpread','Free fall arm spread (°)',30,85,1,'Body'],
  ['fastLean','Fast cruise pitch (°)',45,90,1,'Body'],
  ['brakeSpread','Brake arm flare (°)',25,72,1,'Body'],
  ['cruiseLean','Slow cruise pitch (°)',10,85,1,'Body'],
  ['boost','Boost pitch',35,100,1,'Body'],
  ['dive','Dive pitch',100,180,1,'Body'],
  ['spread','Hover arm angle',8,70,1,'Body'],
  ['bob','Hover amplitude',0,.2,.005,'Body'],
  ['response','Pose response',1,14,.5,'Body'],
  ['anticipation','Brace ahead (s)',0,.3,.01,'Contact'],
  ['recovery','Recovery time (s)',.3,1.4,.05,'Contact'],
  ['recoil','Recoil (°)',0,45,1,'Contact'],
  ['shake','Camera impact',0,1.5,.05,'Contact'],
  ['sparks','Impact effects',0,1.5,.05,'Contact'],
  ['rush','Speed lines',0,1,.05,'Jets'],
  ['wash','Launch vapor',0,1.5,.05,'Jets'],
  ['pack','Back thrust',0,1.5,.05,'Jets'],
  ['palm','Palm thrust',0,1.5,.05,'Jets'],
  ['glow','Exhaust glow',0,2,.05,'Jets'],
  ['trail','Trail duration (s)',0,.45,.01,'Jets'],
  ['idleJet','Hover jet power',.25,1.5,.05,'Jets'],
  ['cruiseJet','W jet power',.3,2,.05,'Jets'],
  ['boostJet','Boost jet power',.5,2.5,.05,'Jets'],
  ['power','Jet length',0,2,.05,'Jets'],
  ['width','Jet width',.25,2,.05,'Jets'],
  ['hands','Hand size',.6,1.6,.01,'Suit'],
  ['feet','Boot size',.65,1.5,.01,'Suit'],
  ['legs','Leg length',.8,1.2,.01,'Suit']
]

export function tools(settings,cancelDrift,changeLevel){
  const find=selector=>document.querySelector(selector)
  document.body.insertAdjacentHTML('beforeend',`<section id="stats" hidden aria-label="Performance" aria-keyshortcuts="F3">
  <div><strong id="fps">—</strong> FPS <span id="frameTime"></span></div>
  Draw calls <b id="calls"></b>
  Triangles <b id="triangles"></b>
  GPU est. <b id="gpu"></b>
</section>
<aside id="panel" hidden>
  <div class="row"><strong>Debug</strong><button id="close" aria-label="Close debug">×</button></div>
  <form id="tuning"><label id="difficulty">Difficulty · restarts flight
    <select name="level"><option>Easy</option><option selected>Medium</option><option>Hard</option></select>
    <small>Easy · unlimited boost<br>Medium · heat and cooling<br>Hard · heat and battery</small>
  </label></form>
  <button id="defaults">Restore defaults</button>
</aside>`)
  find('#map').insertAdjacentHTML('beforebegin','<button id="tune">T · Debug</button>')
  find('#guidebook dl').insertAdjacentHTML('beforeend','<dt>F3 / T</dt><dd>Performance / tuning</dd>')
  let group
  for(const [key,title,min,max,step,section] of fields){
    if(section!==group){
      group=section
      find('#tuning').insertAdjacentHTML('beforeend','<h3>'+section+'</h3>')
    }
    const label=document.createElement('label')
    label.innerHTML=title+'<output></output><input type="range">'
    const slider=label.querySelector('input')
    Object.assign(slider,{min,max,step,defaultValue:settings[key],name:key})
    slider.oninput=()=>{
      settings[key]=slider.valueAsNumber
      label.querySelector('output').value=slider.value
    }
    slider.oninput()
    find('#tuning').append(label)
  }
  const level=find('select[name=level]')
  level.onchange=()=>{level.blur();changeLevel(level.value)}
  function sync(name){
    level.value=name
    for(const name of ['capacity','regen','heating','heatReset','cooling','cutCooling']){
      const enabled=name==='capacity'||name==='regen'?settings.battery:settings.heatEnabled
      find('#tuning').elements[name].parentElement.hidden=!enabled
    }
  }
  find('#defaults').onclick=()=>{
    const prior=level.value
    find('#tuning').reset()
    for(const slider of find('#tuning').elements) slider.oninput?.()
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
  find('#tune').onclick=toggle
  const stats=find('#stats')
  let sampleStart,frames=0,fps='—'
  document.addEventListener('visibilitychange',()=>{sampleStart=undefined})
  function measure(now,ctx){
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
  function key(e){
    if(e.code==='F3'){
      e.preventDefault()
      if(!e.repeat) stats.hidden=!stats.hidden
      return true
    }
    if(e.target===level) return true
    if(e.target.tagName==='INPUT'){
      if(/^(Arrow|Home|End|Page)/.test(e.code)) return true
      e.target.blur()
    }
    return false
  }
  return {panel,toggle,key,sync,measure,get fps(){return fps},pause(){sampleStart=undefined}}
}
