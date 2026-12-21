import {visit,track} from './umami.js'
import {modes} from '../src/quality.js'

const launch=document.querySelector('#launch')
const guide=document.querySelector('#guidebook')
const loading=document.querySelector('#loading')
const start=document.querySelector('#start')
const url=new URL(location.href)
const city=url.searchParams.get('map')
visit()
if(city==='sunset'||(!city&&url.pathname.startsWith('/flight'))){
  document.querySelector('[value="sunset"]').checked=true
}
// Same saved choice Swingverse uses, so Auto / High / Low survive a reload.
function keptMode(){
  const asked=url.searchParams.get('quality')
  if(modes.includes(asked)) return asked
  try{
    const kept=localStorage.getItem('swing-quality')
    if(modes.includes(kept)) return kept
  }catch{}
  return 'auto'
}
function keepMode(mode){
  try{
    if(mode==='auto') localStorage.removeItem('swing-quality')
    else localStorage.setItem('swing-quality',mode)
  }catch{}
}
document.querySelector(`[name="graphics"][value="${keptMode()}"]`).checked=true

document.querySelector('#guide').onclick=()=>guide.showModal()
guide.querySelector('button').onclick=()=>guide.close()
document.addEventListener('keydown',e=>{
  if(e.key!=='?'||e.repeat||document.body.classList.contains('making')||document.querySelector('dialog[open]:not(#guidebook)')) return
  if(guide.open) guide.close()
  else if(launch.hidden) document.querySelector('#help').click()
  else guide.showModal()
  e.stopImmediatePropagation()
})

// Load only the selected city, after the player starts.
await new Promise(resolve=>{start.onclick=resolve})
const chosen=document.querySelector('[name="city"]:checked').value
const chosenQuality=document.querySelector('[name="graphics"]:checked').value
keepMode(chosenQuality)
// Don't pass renderer or animation experiments through to the shared game modules.
if(!__JET_DEV__) url.search=''
url.searchParams.set('map',chosen)
url.searchParams.set('quality',chosenQuality)
history.replaceState(null,'',url)
track('city',{city:chosen})
document.querySelector('#choices').hidden=true
loading.hidden=false
try{
  await import('./flight.js')
  launch.hidden=true
}catch(error){
  console.error(error)
  loading.querySelector('span').textContent='Could not load the city. Check WebGL 2 and your connection.'
  loading.querySelector('b').hidden=loading.querySelector('progress').hidden=true
  loading.querySelector('a').hidden=false
  loading.querySelector('a').href=location.href
}
