import {boostStatus} from './momentum.js'
import {risk,riskDefaults} from './risk.js'
import {MathUtils as M, Vector3} from 'three'

export const spinTime=.4
const loadFraction=.85

// Integrate Shift's smoothstep as angular speed. Peak speed spans the
// fully tucked frames, then the same curve runs backwards to a stop.
function spinTurn(phase,windup){
  const release=Math.min(windup,.8)
  const loaded=release*loadFraction
  const area=(1+release-loaded)/2
  const ramp=t=>t*t*t*(1-.5*t)
  if(phase<loaded) return loaded*ramp(phase/loaded)/area
  if(phase<release) return (phase-loaded/2)/area
  return 1-(1-release)*ramp((1-phase)/(1-release))/area
}

// The camera faces -Z. Keep sidesteps relative to the view while the chest
// stays aimed forward. Only sustained forward flight steers the whole body.
export function movement(motor,k){
  const run=risk(motor)
  const state={risk:run.state,mode:'Hover', spin:1, turn:1, spinWindup:0, spinBurstAge:Infinity, fall:0,fallLegs:0,facing:0, bank:0, pitch:0, windup:0, brake:0,
    rise:0, steer:0, verticalLoad:0, lateral:0, stride:0, prone:0, launch:false, dash:new Vector3(),
    burstAge:Infinity, hit:new Vector3(), hitAge:Infinity, hitSpeed:0, brace:0, compression:0, shock:0}
  const direction=new Vector3()
  let followUp=null, warmAge=Infinity, quick=false
  let pending=null, age=0, shown=false, airborne=false, stopping=0
  // One extra tap can chain a second turn without interrupting the first.
  let queued=false, spinAge=Infinity
  function spin(){
    if(state.spin===1) state.spin=0
    else queued=true
  }
  function prepare(input){
    // Buffer one physical tap without postponing the launch already in progress.
    if(input.momentum&&pending){
      followUp={...input}
      return
    }
    quick=input.momentum&&warmAge<1
    pending={...input}
    age=0
    shown=false
  }
  function cancel(){
    pending=followUp=null
    shown=false
    state.windup=0
  }
  function step(dt,input){
    const s=state, v=motor.travel
    if(input.drift){
      cancel()
      input={...input,x:0,z:0,lift:0,boost:false,hover:false}
    }
    const {yaw,pitch,x,z,lift,boost}=input
    // A solo turn borrows the Shift pose, never its impulse, jet power or cost.
    // Decide on the first step so Shift and F can arrive in either order.
    if(s.spin===0) spinAge=0
    if(pending||boost||s.burstAge<.4) spinAge=Infinity
    if(spinAge===Infinity){
      s.spinWindup=0
      s.spinBurstAge=Infinity
    }else{
      const duration=k.windup
      spinAge+=dt
      if(spinAge<=dt||spinAge<duration){
        s.spinWindup=M.smoothstep(spinAge,0,duration*loadFraction)
        s.spinBurstAge=Infinity
      }else if(s.spinBurstAge===Infinity){
        s.spinBurstAge=0
      }else{
        s.spinWindup=M.damp(s.spinWindup,0,17,dt)
        s.spinBurstAge+=dt
      }
    }
    if(s.spin<1){
      const duration=k.spinTime??spinTime
      s.spin+=dt/duration
      if(s.spin>=1-1e-9){
        s.spin=queued?0:1
        queued=false
      }
      s.turn=spinTurn(s.spin,k.windup/duration)
    }
    const moving=!!(boost||x||z||lift)
    s.launch=false
    let dash=null, launchedNow=false
    if(pending){
      age+=dt
      if(!followUp&&(x||z||lift)) Object.assign(pending,{x,z,lift})
      const normal=pending.lift>0 ? (k.ignition??k.windup) : k.windup
      const duration=quick?Math.min(k.repeatWindup??.08,normal):normal
      if(age>=duration&&(shown||quick)){
        if(quick) s.windup=1
        const a=pending.x, b=pending.z||(!a&&!pending.lift?1:0)
        const c=b*Math.cos(pitch)
        s.dash.set(a*Math.cos(yaw)+c*Math.sin(yaw),pending.lift+b*Math.sin(pitch),
          a*Math.sin(yaw)-c*Math.cos(yaw)).normalize()
        // Repeated taps redirect the impulse instead of stacking unbounded speed.
        if(pending.lift>0) s.dash.set(0,1,0)
        dash=s.dash
        motor.surge.set(0,0,0)
        if(!input.momentum){
          motor.burst(dash,k.burstSpeed*(pending.lift>0 ? .32 : 1))
          s.launch=true
        }
        pending=null
        launchedNow=true
      }else{
        // Always show the windup for a frame before launching, even when a
        // low frame rate skips the whole duration in one step.
        const target=M.smoothstep(age,0,duration*loadFraction)
        if(target>0){
          s.windup=Math.max(s.windup,target)
          shown=true
        }
      }
    }
    // Let the legs trail the first push, then extend into sustained flight.
    // The launch frame holds the full windup; release starts on the next step.
    if(!pending&&!launchedNow) s.windup=M.damp(s.windup,0,s.verticalLoad>0?4:17,dt)
    const ascent=boost&&lift>0&&!pending
    const loading=!!(pending&&pending.lift>0)
    const previousLoad=s.verticalLoad
    s.verticalLoad=pending?(loading?s.windup:0):Math.min(previousLoad,s.windup)
    s.vent=loading&&previousLoad<.46&&s.verticalLoad>=.46
    const spinning=s.spin>.08&&s.spin<.92
    const rollWeight=s.spin<1?Math.sin(Math.PI*s.spin)**2:0
    if(input.momentum){
      // Keep sustained forward boost running through a horizontal windup.
      motor.step(dt,{...input,boost:boost&&!loading,lift:loading?0:lift,dash,spinning,rollWeight,damage:run.state.damage},k)
      run.step(dt,k.clearance==null?{...riskDefaults,...k}:k,spinning)
      s.launch=motor.fired
      warmAge=motor.thrust===1?0:warmAge+dt
      if(launchedNow&&followUp){
        if(s.launch&&boostStatus(motor,followUp,k)==='Ready') prepare(followUp)
        followUp=null
      }
    }else motor.step(dt,ascent?{...input,ascent}:loading?{...input,lift:0,boost:false}:input,k)
    const level=Math.hypot(v.x,v.z), speed=v.length()
    const forward=v.x*Math.sin(yaw)-v.z*Math.cos(yaw)
    const across=v.x*Math.cos(yaw)+v.z*Math.sin(yaw)
    const surge=motor.surge.length()
    // The sweep clips velocity before we see it. React to the lost normal
    // speed, leaving glancing contact free to carry the body along the wall.
    s.hitAge+=dt
    if(motor.impact && motor.impact.speed>2){
      s.hit.copy(motor.impact.normal)
      s.hitSpeed=motor.impact.speed
      s.hitAge=0
      stopping=0
      airborne=false
    }
    // Give the limbs a few frames to prepare. The ray only affects posing,
    // and the cylinder sweep remains the authority for actual contact.
    const distance=speed*(k.anticipation??.16)
    s.prepare=0
    if(speed>6&&distance>0){
      direction.copy(v).normalize()
      const pad=.35+.55*Math.abs(direction.y)
      const gap=motor.reach(motor.position,direction,pad+distance)-pad
      s.prepare=1-M.smoothstep(gap,0,distance)
    }
    const floor=s.hit.y>.65
    const energy=M.clamp((s.hitSpeed-2)/(floor?17:35),0,1)
    const phase=s.hitAge/(k.recovery??.65)
    const fold=M.smoothstep(phase,0,.17)*(1-M.smoothstep(phase,.19,1))
    s.shock=energy*(1-M.smoothstep(phase,0,.45))
    s.brace=floor?0:Math.max(fold*energy,.45*s.shock)
    s.compression=floor?Math.max(fold*energy,.22*s.shock):0
    const pinned=motor.blocked&&speed<2
    const climbing=!motor.drifting&&ascent&&!pinned&&v.y>2
    s.rise=M.damp(s.rise,climbing?1:0,7,dt)
    const flying=motor.drifting||!ascent&&!pinned&&(input.momentum
      ?speed>8&&!input.hover&&!motor.reverse&&motor.phase!=='Hover'
      :boost||forward>k.speed*.55||s.prone>.55&&z>0)
    const ground=motor.grounded&&level<1&&lift<=0&&!s.launch
    if(!input.momentum&&airborne&&!moving&&surge<8&&!pending) stopping=1
    if(moving||s.launch||ground) stopping=0
    airborne=flying&&moving||airborne&&surge>=8||s.launch&&flying
    stopping=Math.max(0,stopping-dt/k.stopTime)
    // Momentum phases decide when the air brake is out; on release the
    // motor runs Brake then Hover, and the brake weight eases the pose out.
    const braking=input.momentum
      ?M.damp(s.brake,motor.phase==='Brake'?Math.min(1,speed/12):0,10,dt)
      :Math.sin(Math.PI*stopping)
    s.brake=braking
    const dive=flying&&v.y< -8&&-v.y>.6*level
    s.mode=pending?'Windup':ground?'Land':!floor&&s.shock+s.brace>.04?'Impact':pinned?'Brace':
      motor.blocked?'Slide':input.momentum?motor.phase:climbing?'Ascent':surge>8?'Burst':stopping?'Brake':
      dive?'Dive':boost?'Boost':flying?'Cruise':Math.abs(across)>2?'Strafe':'Hover'
    const flat=flying&&!ground&&!stopping
    const prone=flat?M.smoothstep(speed,2,Math.min(15,k.speed*.75))*(1-.82*s.brace):0
    s.prone=M.damp(s.prone,prone,k.response,dt)
    // Let the pilot look around while the unpowered body follows its momentum.
    const travel=flat&&!motor.redirect&&level>1?Math.atan2(v.x,-v.z):motor.drifting?s.facing:yaw
    const error=Math.atan2(Math.sin(travel-s.facing),Math.cos(travel-s.facing))
    const turn=M.damp(0,error,k.turn,dt)
    s.facing+=turn
    // Reach with the outside arm before the bank settles. In a climb the
    // camera stays behind the backpack while the feet swing under the hips.
    const steering=climbing?x:flat?M.clamp(turn/dt/2,-1,1):0
    s.steer=M.damp(s.steer,steering,9,dt)
    const lateral=M.clamp(across/k.burstSpeed,-1,1)
    s.lateral=M.damp(s.lateral,flat||ascent?0:lateral,10,dt)
    s.stride=M.damp(s.stride,flat||ascent?0:M.clamp(forward/k.speed,-1,1),10,dt)
    const roll=steering*k.bank*(climbing ? .72 : s.prone)
    s.bank=M.damp(s.bank,roll,7,dt)
    // A dive follows the actual descent angle. Vertical hover controls never
    // flip the body head-first. On release the feet swing ahead to brake.
    // Keep the high-speed silhouette through a throttle release. The arms
    // catch the air first, then the torso pitches up as the speed bleeds off.
    const cruise=input.momentum&&motor.phase!=='Dive'&&motor.thrust!==1&&!s.launch&&s.burstAge>.4
    const fast=M.smoothstep(level,12,44)
    const lean=cruise?M.lerp(k.cruiseLean??30,k.fastLean??82,fast):k.boost
    const falling=motor.drifting&&!ground?1:0
    s.fall=M.damp(s.fall,falling,falling?6:10,dt)
    s.fallLegs=M.damp(s.fallLegs,s.fall,falling?7:12,dt)
    const slope=M.radToDeg(Math.atan2(v.y,level))
    const angle=M.lerp(lean-slope,(k.fallLean??68)-.65*slope,s.fall)
    const catchAir=input.momentum?braking:0
    const target=(1-.84*s.prepare)*prone*M.clamp(angle,0,k.dive)*(1-.65*catchAir)+s.stride*16+s.rise*(6+z*17)-braking*23
    const front=s.hit.z*Math.cos(s.facing)-s.hit.x*Math.sin(s.facing)
    const recoil=(k.recoil??29)*s.brace*front
    s.pitch=M.damp(s.pitch,target-recoil,Math.max(k.response,22*s.shock,18*s.prepare),dt)
    s.burstAge=s.launch?0:s.burstAge+dt
    return s
  }
  return {step,prepare,cancel,spin,get winding(){return !!pending}}
}
