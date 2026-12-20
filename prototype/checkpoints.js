import {Line3, Vector3} from 'three'
import {course as mapCourse,island} from './flight-map.js'
import {spheres} from '../src/game/routes/spheres.js'

import {crossing,tunnel,gantry,entrance,exit} from './works.js'

const {legs:upstreamLegs,rings:upstream,start,title,version,margin}=mapCourse
export const rings=island?upstream:[upstream[0],crossing,[74,5,-173,15],...tunnel,[225,5,-173,12],
  gantry,entrance,exit,[463,7,-127,14],...upstream.slice(4)]
const legs=island?upstreamLegs:[{name:'The Drop',end:1},{name:'Waterfront',end:2},{name:'The Tunnel',end:6},{name:'Power Station',end:10},
  ...upstreamLegs.slice(2).map(({name,end})=>({name,end:end+7}))]
const course=rings.map(([x,y,z,r,kind])=>({x,y,z,r,axis:kind==='sphere'?null:kind,point:new Vector3(x,y,z)}))
const baseKey='peregrine-tunnel-'+version
const time=cs=>Math.floor(cs/6000)+':'+(cs%6000/100).toFixed(2).padStart(5,'0')

export function summit(motor,made){
  const gates=made?made.orbs.map(({x,y,z})=>({x,y,z,r:13,point:new Vector3(x,y,z)})):course
  const path=new Line3(), nearest=new Vector3()
  const run={course:gates,motor,t:0}
  function reset(){
    Object.assign(run,{state:'ready',elapsed:0,mark:0,passed:-Infinity,splits:[]})
    path.end.copy(motor.position)
  }
  function step(dt){
    run.t+=dt
    if(run.state==='done') return
    const p=motor.position
    path.start.copy(path.end)
    path.end.copy(p)
    if(run.state==='ready'){
      if(made?p.distanceTo(made.start)<13:Math.hypot(p.x-start.x,p.z-start.z)<start.r&&p.y>start.y-8) return
      run.state='run'
    }
    run.elapsed+=dt
    // The flight motor already tracks the hips. Sweep them between frames.
    const ring=gates[run.mark]
    let fraction
    if(ring.axis){
      // A doorway counts only when crossing its plane inside the opening.
      const axis=ring.axis, travel=p[axis]-path.start[axis]
      if(!travel) return
      fraction=(ring[axis]-path.start[axis])/travel
      if(fraction<0||fraction>1) return
    }else fraction=path.start.equals(p)?1:path.closestPointToPointParameter(ring.point,true)
    if(path.at(fraction,nearest).distanceTo(ring.point)>ring.r+(ring.axis?0:margin)) return
    run.splits.push(Math.max((run.splits.at(-1)||0)+1,Math.round((run.elapsed-dt*(1-fraction))*100)))
    run.passed=run.t
    if(++run.mark===gates.length) run.state='done'
  }
  reset()
  return {run,reset,step}
}

export function checkpoints(ctx,motor,track){
  let race,run,course,custom
  const marker=document.querySelector('#marker'), status=document.querySelector('#objective')
  let trail,key,best
  function reset(on,level,made){
    trail?.hide()
    if(!on){run=null;return}
    custom=!!made
    race=summit(motor,made)
    run=race.run
    course=run.course
    const next=custom?(island?'flight-manhattan-':'flight-')+level+JSON.stringify(made):level==='Medium'?baseKey:baseKey+'-'+level
    if(next!==key){
      key=next
      best=null
      try{
        const saved=JSON.parse(localStorage.getItem(key))
        if(Array.isArray(saved)&&saved.length===course.length&&saved.every((v,i)=>Number.isSafeInteger(v)&&v>(saved[i-1]||0))) best=saved
      }catch{}
    }
    trail??=spheres(ctx)
    race.reset()
    marker.hidden=status.hidden=false
  }
  function step(dt,camera){
    const finished=run.state==='done'
    race.step(dt)
    trail.draw(camera,run)
    if(finished) return
    if(run.state==='done'){
      marker.hidden=true
      const total=run.splits.at(-1), record=!best||total<best.at(-1)
      if(record){
        best=run.splits
        try{localStorage.setItem(key,JSON.stringify(best))}catch{}
      }
      status.textContent=(custom?'Custom':title)+' · '+time(total)+(record?' · New best':' · Best '+time(best.at(-1)))+' · R to retry'
      return
    }
    const point=course[run.mark].point
    track(camera,point,point.distanceTo(motor.position))
    if(run.state==='ready'){
      status.textContent=(custom?'Leave the start to begin':title+' · W off the roof, then C to dive')+(best?' · Best '+time(best.at(-1)):'')
      return
    }
    const leg=custom?{name:"Custom"}:legs.find(l=>run.mark<=l.end)
    const delta=best&&run.mark?run.splits.at(-1)-best[run.mark-1]:null
    status.textContent=leg.name+' · '+run.mark+'/'+course.length+' · '+time(Math.floor(run.elapsed*100))+
      (delta===null?'':' · '+(delta>0?'+':'')+(delta/100).toFixed(2)+' s')
  }
  return {reset,step,get run(){return run},get target(){return course[run.mark]?.point}}
}
