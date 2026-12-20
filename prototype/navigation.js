import {atlas} from '../src/game/routes/atlas.js'
import {footprints,minimap} from '../src/game/routes/minimap.js'
import {aim,arrived,grounds,landing} from '../src/game/routes/travel.js'
import {course,island} from './flight-map.js'
import {rings} from './checkpoints.js'

export function navigation(ctx,motor,race,hunt,edit,pause,relocate){
  const radar=document.querySelector('#radar'), hud=document.querySelector('#hudToggle')
  const dialog=document.querySelector('#flightAtlas'), host=dialog.querySelector('article')
  const note=dialog.querySelector('output')
  host.dataset.city=island?'manhattan':'sunset'
  const {north,start}=course
  const {camera,waterAt:water}=ctx
  const ground=grounds(ctx,motor)
  const city=island?null:footprints(ctx.shapes)
  const drone={x:0,z:0,r:5}
  const chase={state:'run',course:[drone],mark:0}
  const idle={state:'idle',course:[],mark:0}
  const display={motor,reach:240}
  let small,centre,chart,trip

  function route(){
    if(race.run) return race.run
    if(!hunt.target) return idle
    drone.x=hunt.target.x
    drone.z=hunt.target.z
    return chase
  }

  function draw(t,dt){
    radar.hidden=hud.getAttribute('aria-pressed')==='false'
    if(radar.hidden) return
    const p=motor.position
    // Cache a local patch, not an island-sized canvas at two metres per pixel.
    if(!small||island&&Math.hypot(p.x-centre.x,p.z-centre.z)>450){
      small?.canvas.remove()
      const blocks=city??footprints(ctx.towers.filter(b=>Math.abs(b.x-p.x)<1400&&Math.abs(b.z-p.z)<1400))
      small=minimap(radar,blocks,water,north)
      centre=p.clone()
    }
    const {course,mark,state}=route()
    Object.assign(display,{course,mark,state})
    const reach=240+Math.min(480,motor.travel.length()*5)
    display.reach+=(reach-display.reach)*(1-Math.exp(-dt*3))
    small.draw(display,camera,t)
  }

  const full=atlas({host,camera,motor,
    view(){host.hidden=false;dialog.showModal()},
    race:{chart:()=>chart??={blocks:city??footprints(ctx.towers),north,start,water,land:ctx.basemap,
      course:rings.map(([x,y,z,r])=>({x,y,z,r}))}},
    routes(){
      const run=route()
      const origin=race.run?edit.path('Checkpoints')?.start??start:motor.position
      return {state:run.state,mark:run.mark,way:{start:origin,course:run.course}}
    },
    trip:{
      free:()=>!trip,
      ends:()=>race.run?.state==='run'||!!hunt.target&&motor.active,
      aim:(x,z)=>aim(x,z,ground),
      go(x,z){
        trip={position:motor.position.clone().set(x,120,z),elapsed:0}
        note.textContent='Loading destination…'
      }
    }
  })
  function toggle(){
    if(trip||edit.active) return
    if(dialog.open) return dialog.close()
    pause()
    note.textContent=''
    full.open('flight')
  }
  radar.onclick=toggle
  host.onclick=e=>{if(e.target.closest('[data-do="map"]')) toggle()}
  dialog.oncancel=e=>{if(trip) e.preventDefault()}
  dialog.onclose=()=>{host.hidden=true;radar.blur()}

  function update(t,dt,actor){
    if(!trip) return
    const {position}=trip, {x,z}=position
    if(ctx.island){
      // Keep streaming while the flight clock and controls are paused.
      trip.elapsed+=dt
      camera.position.set(x+40,150,z+40)
      camera.lookAt(position)
      ctx.render(t+trip.elapsed,dt,position,actor)
      if(trip.elapsed<.25||!arrived(ctx.island.tiles,position)){
        if(trip.elapsed<15) return
        note.textContent='Destination unavailable. Pick another spot.'
        trip=null
        return
      }
    }
    const spot=landing(x,z,ground)
    trip=null
    if(!spot){
      note.textContent='No clear landing nearby. Pick another spot.'
      return
    }
    relocate(spot)
    dialog.close()
  }
  return {draw,toggle,update,get open(){return dialog.open}}
}
