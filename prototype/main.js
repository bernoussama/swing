import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { suit } from './suit.js'
import { animator } from './poses.js'

const find=selector=>document.querySelector(selector)
const scene=new T.Scene()
const camera=new T.PerspectiveCamera(27,1,.05,50)
const renderer=new T.WebGLRenderer({canvas:find('canvas'),alpha:true,antialias:true})
const orbit=new OrbitControls(camera,renderer.domElement)
orbit.enablePan=false
orbit.enableDamping=true
orbit.minDistance=1.4
orbit.maxDistance=15
function reset(){
  const narrow=matchMedia('(max-width:820px),(max-aspect-ratio:1/1)').matches
  const distance=Math.max(narrow?8.4:5.98,4.9*innerHeight/innerWidth)
  camera.position.set( .21,.04,1).normalize().multiplyScalar(distance)
  orbit.target.set(0,-.06,0)
  orbit.update()
}
function resize(){
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  renderer.setSize(innerWidth,innerHeight)
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
  reset()
}
resize()
window.addEventListener('resize',resize)
find('#reset').onclick=reset

const settings={}
const fields=[
  ['hands','Hand size',1,.6,1.6,.01],
  ['feet','Boot size',1,.65,1.5,.01],
  ['legs','Leg length',1,.8,1.2,.01],
  ['spread','Hover arm angle',27,8,70,1],
  ['bob','Hover amplitude',.045,0,.2,.005],
  ['boost','Boost pitch',78,35,100,1],
  ['dive','Dive pitch',145,100,180,1],
  ['response','Transition speed',6,1,14,.5],
  ['steer','Ascent steering',.88,0,1,.01],
  ['hipLag','Hip counter-lean',.56,0,1,.01],
  ['reach','Outside arm (°)',51,0,70,1],
  ['pack','Back thrust',.67,0,1.5,.05],
  ['palm','Palm thrust',.85,0,1.5,.05],
  ['power','Jet length',1,0,2,.05],
  ['width','Jet width',1,.25,2,.05]
]
for(const [key,title,value,min,max,step] of fields){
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
  for(const slider of find('form').elements) if(slider.oninput) slider.oninput()
}
const panel=find('#panel')
function toggle(){
  panel.hidden=!panel.hidden
  find('#tune').setAttribute('aria-expanded',String(!panel.hidden))
}
find('#close').onclick=find('#tune').onclick=toggle

const modes=['Hover','Boost','Dive','Land','Study','Ascent']
let mode='Study', paused=false, restart=false
function select(name){
  mode=name
  restart=true
  if(paused) find('#pause').click()
  for(const btn of document.querySelectorAll('nav button')) btn.setAttribute('aria-pressed',String(btn.value===mode))
}
modes.forEach((name,i)=>{
  const button=document.createElement('button')
  button.value=name
  button.innerHTML='<kbd>'+(i+1)+'</kbd>'+name
  button.onclick=()=>select(name)
  find('nav').append(button)
})
select(mode)
find('#pause').onclick=()=>{
  paused=!paused
  find('#pause').textContent=paused?'▷   Resume':'Ⅱ   Pause'
}
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.repeat) return
  if(modes[e.key-1]) select(modes[e.key-1])
  if(e.key==='Escape'&&!panel.hidden) toggle()
  if(e.key.toLowerCase()==='t') toggle()
})

const rig=await suit(scene)
const pose=animator(rig,settings)
// A soft contact patch follows each sole when the character stands for inspection.
const shadows=rig.limbs.map(({boot})=>{
  const shadow=new T.Mesh(new T.PlaneGeometry(.5,.65),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 p;
      void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      void main(){gl_FragColor=vec4(.09,.065,.08,.5*exp(-dot(p,p)*28.));}`
  }))
  scene.add(shadow)
  shadow.rotation.x=-Math.PI/2
  return ()=>{
    shadow.visible=mode==='Study'
    if(!shadow.visible) return
    shadow.position.set(0,-.101*settings.feet,.067*settings.feet)
    boot.localToWorld(shadow.position)
  }
})
let previous=performance.now(), time=0
renderer.setAnimationLoop(now=>{
  const dt=Math.min(.1,(now-previous)/1000)
  previous=now
  if(!paused) time+=dt
  pose(mode,time,paused?0:dt,restart)
  for(const update of shadows) update()
  restart=false
  orbit.update()
  renderer.render(scene,camera)
})
