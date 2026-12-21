import {Vector3, MathUtils as M} from 'three'

export const tuning=[
  ['gravity','Gravity (m/s²)',23.5,5,35,.5],
  ['stall','Full lift speed (m/s)',19,8,40,1],
  ['drag','Drag (1/m)',.0025,.0005,.008,.0001],
  ['turnForce','Turning force (m/s²)',92,15,120,1],
  ['cruiseTurn','Off-boost steering bonus (%)',35,0,80,5],
  ['exitTurn','Boost exit assist (%)',110,0,200,5],
  ['flipTurn','Spin steering bonus (%)',75,0,150,5],
  ['pickup','Launch response (1/s)',4,0,8,.25],
  ['drive','Forward / reverse thrust (m/s²)',10,2,30,1],
  ['jets','Side / climb thrust (m/s²)',35,22,70,1],
  ['afterburner','Boost thrust (m/s²)',33,5,80,1],
  ['impulse','Burst impulse (m/s)',18,5,40,1],
  ['redirectRate','Thrust recovery turn (°/s)',480,180,720,10],
  ['turnLoss','Speed loss per 90°',.18,0,.5,.01],
  ['airBrake','Brake strength',2.8,.5,6,.1],
  ['capacity','Battery capacity',100,40,250,5],
  ['regen','Recharge per second',14,2,35,1],
  ['heating','Boost heat per second',30,10,70,1],
  ['heatReset','Boost recovery heat (%)',80,10,95,5],
  ['cooling','Cooling per second',21,5,50,1],
  ['cutCooling','Free-fall cooling (×)',2,1,4,.25]
]
export const levels={
  Easy:{heatEnabled:false,battery:false},
  Medium:{heatEnabled:true,battery:false},
  Hard:{heatEnabled:true,battery:true}
}
export const momentumDefaults={...levels.Medium,...Object.fromEntries(tuning.map(([key,,value])=>[key,value]))}
export const ready={active:false,reverse:false,drifting:false,redirect:0,exitTime:0,coast:0,energy:1,heat:0,hot:false,empty:false,phase:'Ready',fired:false}

// Share of battery (in capacity units) a burst costs, and the heat it adds.
const BURST_CHARGE=12, BURST_HEAT=.14
// Hysteresis: after a cutout, wait for this much cooling / recharge.
export const EMPTY_RESET=.18

export const thrustPower=(damage,k)=>damage>=1?(k.limp??42)/100:1-.32*damage

export function boostStatus(m,input,k){
  if(input.drift) return 'Cut off'
  if(input.hover) return 'Hover lock'
  if(k.battery&&m.empty) return 'Charging'
  if(k.heatEnabled&&m.hot) return 'Cooling'
  if(k.battery&&m.energy*k.capacity<BURST_CHARGE-1e-9) return 'Hold only'
  return 'Ready'
}
export const burstPercent=k=>Math.ceil(100*BURST_CHARGE/k.capacity)

const DIVE_TILT=-1.32
// Upstream's fall model: a dive pulls 2.15 g, and falls meet terminal drag.
const DIVE_GRAVITY=2.15, FALL_DRAG_SPEED=30, TERMINAL=105, DIVE_TERMINAL=108
export const MAX_SPEED=114
// A burst carries the suit before the auto-brake may catch it.
const BURST_COAST=.4, EXIT_WINDOW=.22
// Powered hover: vertical thrust balances weight and damps vertical speed.
const HOVER_DAMP=4, HOVER_SPEED=1.2, HOVER_THRUST=.22

const aim=new Vector3(), level=new Vector3(), right=new Vector3(), axis=new Vector3()
export function accelerate(m,dt,input,k){
  let {x=0,z=0,lift=0,yaw=0,pitch=0,boost=false,hover=false,dash=null}=input
  const v=m.velocity
  m.fired=false
  if(!k.heatEnabled){m.heat=0;m.hot=false}
  if(!k.battery){m.energy=1;m.empty=false}
  const drift=!!input.drift
  const wants=!!(drift||x||z||lift||boost||dash||hover)
  if(!m.active&&!wants){m.thrust=.18;m.coast=0;return}
  if(!m.active){m.active=true;m.coast=0}
  if(!(dt>0)) return
  // A release without forward thrust brakes vertically, even after a long drop.
  const cancel=hover||z<0||m.blocked||m.grounded||m.empty||input.cancelDrift
  if(cancel||drift) m.redirect=0
  else if(m.drifting&&(z>0||boost)) m.redirect=180/k.redirectRate
  m.drifting=drift
  if(drift){
    x=z=lift=0
    hover=boost=false
    dash=null
    m.coast=0
  }
  if(lift||x||dash) m.redirect=0
  const dive=lift<0, reverse=z<0&&!dive
  const tilt=dive?DIVE_TILT:pitch
  const cosTilt=Math.cos(tilt)
  aim.set(Math.sin(yaw)*cosTilt,Math.sin(tilt),-Math.cos(yaw)*cosTilt)
  level.set(Math.sin(yaw),0,-Math.cos(yaw))
  right.set(Math.cos(yaw),0,Math.sin(yaw))
  if(reverse){
    aim.negate()
    level.negate()
    m.reverse=true
  }
  // Help finish a bend when the burst fires near the new heading. A boost
  // fired across the old line or on a straight earns no steering for later.
  if(cancel||drift||lift||x||dash) m.exitTime=0
  // A burst is one impulse, refused when it cannot be paid for or is unsafe.
  if(dash&&boostStatus(m,input,k)==='Ready'){
    if(!cancel&&!lift&&!x&&v.length()>k.stall){
      const angle=v.angleTo(dash)
      m.exitTime=EXIT_WINDOW*(1-M.smoothstep(angle,Math.PI/6,Math.PI/3))
    }
    v.addScaledVector(dash,k.impulse)
    if(k.battery) m.energy=Math.max(0,m.energy-BURST_CHARGE/k.capacity)
    if(k.heatEnabled) m.heat=Math.min(1,m.heat+BURST_HEAT)
    m.fired=true
    m.coast=BURST_COAST
    if(m.heat>=1) m.hot=true
    if(m.energy<=0) m.empty=true
  }
  // Substeps keep tight turns and battery thresholds stable on slow frames.
  const steps=Math.max(1,Math.ceil(dt*120)), h=dt/steps
  let coast=m.coast??0
  for(let i=0;i<steps;i++){
    // A burst only carries when its tap is let go. Any later held control
    // clears the grace, so releasing that control auto-brakes at once.
    if((x||z||lift||boost||hover)&&!m.fired) coast=0
    else coast=Math.max(0,coast-h)
    const redirect=m.redirect>0&&!m.empty
    const powered=!m.empty&&!hover
    const burn=powered&&boost&&!m.hot
    const exit=M.smoothstep(m.exitTime,0,EXIT_WINDOW)
    m.exitTime=Math.max(0,m.exitTime-h)
    const hold=hover&&!m.empty&&!dive
    const climb=powered&&lift>0
    const drive=powered&&(z!==0||redirect)&&!dive
    const side=powered&&x!==0
    // Release with power left: auto-brake and settle into a powered hover.
    // A live boost or a fresh burst keeps the suit flying first.
    const released=!x&&!z&&!lift&&!hover&&!(boost&&!m.hot)
    const auto=!drift&&!redirect&&released&&!m.empty&&coast<=0
    const settling=hold||auto
    const speed=v.length()
    const liftRatio=Math.min(1,(speed/k.stall)**2)
    // Below stall speed a launch stays level: looking down only tilts the
    // flight once there is enough airspeed for the wings to bite.
    const launching=!dive&&speed<k.stall&&aim.y<0&&(drive||burn)
    const target=launching?level:aim
    // On a W/S reversal, thrust against the old velocity until it crosses
    // zero. Steering a 180° turn here would send the pilot through a loop.
    const braking=m.reverse&&(drive||burn)&&v.dot(target)<0
    if(!reverse&&(!braking||dive)&&(drive||burn||dive||speed<HOVER_SPEED||drift)) m.reverse=false
    // Powered thrust vectors toward the view; a dive uses its wings to nose
    // down. An unpowered fall gets no free steering or lift.
    if(speed>1e-3&&(drive||burn||dive)&&!hold&&!braking&&!auto&&!climb&&!side){
      axis.crossVectors(v,target)
      if(axis.lengthSq()<1e-12){
        axis.crossVectors(v,right)
        if(axis.lengthSq()<1e-12) axis.set(0,1,0)
      }
      // Held boost retains its original turn rate. The spin peaks mid-roll.
      const cruise=burn?0:k.cruiseTurn*M.smoothstep(speed,k.stall,2*k.stall)
      const assist=1+(cruise+exit*k.exitTurn+(input.rollWeight??0)*k.flipTurn)/100
      const rate=drive||burn ? assist*k.turnForce/Math.max(speed,k.stall)
        : k.turnForce*liftRatio/Math.max(speed,1e-3)
      const angle=v.angleTo(target)
      const turn=Math.min(angle,(redirect?M.degToRad(k.redirectRate):rate)*h)
      v.applyAxisAngle(axis.normalize(),turn)
      if(turn>=angle) m.exitTime=0
      if(redirect){
        v.multiplyScalar((1-k.turnLoss)**(turn/(Math.PI/2)))
        m.redirect=turn>=angle?0:Math.max(0,m.redirect-h)
      }
    }
    // Real vertical gravity: a dive pulls 2.15 g and any fall meets terminal
    // drag above 30 m/s.
    const gravity=k.gravity*(dive?DIVE_GRAVITY:1)
    const terminal=dive?DIVE_TERMINAL:TERMINAL
    const fallDrag=v.y<-FALL_DRAG_SPEED
      ? M.clamp((v.y*v.y-FALL_DRAG_SPEED*FALL_DRAG_SPEED)/(terminal*terminal-FALL_DRAG_SPEED*FALL_DRAG_SPEED),0,1)
      : 0
    const weight=k.gravity
    if(settling){
      // Jets balance weight and damp vertical speed. Gravity still acts, so a
      // climb arcs over and a fall is caught by finite thrust.
      const up=M.clamp(weight-HOVER_DAMP*v.y,0,Math.max(k.jets,weight))
      v.y+=(up-weight*(1-fallDrag))*h
    } else {
      // In powered flight lift acts across the flight path. Gravity still
      // accelerates a descent and slows a pull-up. Below stall the jets
      // support the remaining weight, so W can launch from a rooftop.
      const g=gravity*(1-fallDrag)
      if(!dive&&(drive||side||burn)&&!climb){
        if(speed>1e-4) v.addScaledVector(v,-g*h*liftRatio*v.y/(speed*speed))
      }else v.y-=(g-(climb?weight*liftRatio:0))*h
    }
    if(climb) v.y+=k.jets*h
    if(side) v.addScaledVector(right,x*k.jets*h)
    // Classic closes the gap to 20 m/s at 4/s. Hand off to steady
    // thrust as we reach cruise so a quicker start adds no top speed.
    if(drive&&z!==0){
      const pickup=k.pickup*(20-speed)
      v.addScaledVector(target,Math.max(k.drive,pickup)*h)
    }
    if(burn) {
      if(climb) v.y+=k.afterburner*h
      else v.addScaledVector(target,k.afterburner*h)
    }
    const airBrake=braking||hold||auto ? k.airBrake : 0
    v.multiplyScalar(Math.exp(-(k.drag*v.length()+airBrake)*h))
    v.clampLength(0,MAX_SPEED)
    const cost=(burn?19:0)+(drive?4:0)+(climb?10:0)+(side?5:0)+
      (hold?8:!dive&&!climb&&(drive||side||burn)?8*(1-liftRatio):0)
    if(k.battery) m.energy=M.clamp(m.energy+(cost?-cost:k.regen)*h/k.capacity,0,1)
    if(k.heatEnabled){
      const cooling=k.cooling*(drift?k.cutCooling:1)
      m.heat=M.clamp(m.heat+(burn?k.heating:-cooling)*h/100,0,1)
      m.hot=m.hot ? m.heat>k.heatReset/100 : m.heat>=1
    }
    m.empty=m.empty ? m.energy<EMPTY_RESET : m.energy<=0
    const caught=v.length()<HOVER_SPEED
    m.thrust=burn||m.fired?1:climb?.8:drive||side?.48:settling?HOVER_THRUST:0
    m.phase=drift?'Free fall':redirect?'Redirect':hold?'Hover':braking?'Brake':m.fired?'Burst':burn?'Boost':climb?'Climb':
      dive?'Dive':drive?(reverse?'Reverse':'Cruise'):side?'Strafe':auto?(caught?'Hover':'Brake'):
      v.length()<k.stall?'Stall':'Glide'
  }
  m.coast=coast
}
