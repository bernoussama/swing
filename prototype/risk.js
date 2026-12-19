import {Vector3} from 'three'

export const riskTuning=[
  ['clearance','Near miss radius (m)',4,1,9,.5],
  ['passSpeed','Minimum speed (m/s)',26,10,65,1],
  ['reward','Cooling / recharge (%)',18,0,40,1],
  ['safeHit','Safe impact (m/s)',10,3,25,1],
  ['damageRate','Damage per excess m/s (%)',1.15,.2,3,.05],
  ['ignitionDamage','Pack fire (%)',60,20,95,5],
  ['limp','Thrust after explosion (%)',42,25,80,1],
  ['spinSave','Spin protection (%)',70,0,90,5]
]
export const riskDefaults=Object.fromEntries(riskTuning.map(([key,,n])=>[key,n]))

// Check the city collision shapes in local coordinates, including rotated bridges.
function distance(s,p){
  const x=p.x-s.x,z=p.z-s.z
  const dy=Math.max(0,s.minY-p.y,p.y-s.maxY)
  if(s.r) return Math.hypot(dy,Math.max(0,Math.hypot(x,z)-s.r))
  return Math.hypot(dy,Math.max(0,Math.abs(x*s.cos-z*s.sin)-s.w/2),
    Math.max(0,Math.abs(x*s.sin+z*s.cos)-s.d/2))
}

export function risk(motor){
  const state={hitAge:Infinity,loss:0,saved:0,damage:0,burning:false,exploded:false,proximity:0,event:'',age:0,passes:0}
  const last=motor.position.clone(), sample=new Vector3(), nearby=[]
  let passing=false, cooldown=0, travel=0
  function step(dt,k,spin){
    const p=motor.position,speed=motor.travel.length(),hit=motor.impact
    const r=k.clearance
    state.age+=dt
    state.hitAge+=dt
    state.exploded=false
    state.proximity=0
    cooldown=Math.max(0,cooldown-dt)
    if(hit||motor.blocked||motor.grounded||speed<k.passSpeed){
      passing=false
      travel=0
      if(hit||motor.blocked) cooldown=.65
    }else{
      const length=last.distanceTo(p)
      const n=Math.max(1,Math.ceil(length/Math.max(1,r*.6)))
      const shapes=motor.geo.query(Math.min(last.x,p.x)-r,Math.min(last.z,p.z)-r,
        Math.max(last.x,p.x)+r,Math.max(last.z,p.z)+r,nearby,Math.min(last.y,p.y)-r,Math.max(last.y,p.y)+r)
      let gap=r
      for(let i=1;i<=n;i++){
        sample.lerpVectors(last,p,i/n)
        for(const s of shapes) if(s.player) gap=Math.min(gap,distance(s,sample))
      }
      state.proximity=1-gap/r
      if(gap<r&&!cooldown){
        passing=true
        travel+=length
      }else if(passing){
        // Award on clean exit only. A long wall is one pass.
        if(travel>=2){
          state.passes++
          state.event='Near miss'
          state.age=0
          state.saved=Math.min(k.reward,Math.round(100*Math.max(k.heatEnabled?motor.heat:0,k.battery?1-motor.energy:0)))
          if(k.heatEnabled) motor.heat=Math.max(0,motor.heat-k.reward/100)
          if(k.battery) motor.energy=Math.min(1,motor.energy+k.reward/100)
          cooldown=.5
        }
        passing=false
        travel=0
      }
    }
    last.copy(p)
    if(hit&&hit.speed>k.safeHit&&state.damage<1){
      const saved=spin&&speed>hit.speed
      const loss=(hit.speed-k.safeHit)*k.damageRate/100*(saved?1-k.spinSave/100:1)
      state.loss=Math.min(1-state.damage,loss)
      state.damage=Math.min(1,state.damage+loss)
      state.hitAge=0
      state.exploded=state.damage===1
      state.event=state.exploded?'Pack destroyed':saved?'Spin save':'Impact'
      state.age=0
    }
    state.burning=state.damage>=k.ignitionDamage/100&&state.damage<1
    return state
  }
  return {state,step}
}
