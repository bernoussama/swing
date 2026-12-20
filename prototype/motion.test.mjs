import test from 'node:test'
import assert from 'node:assert/strict'
import {flightMotor,defaults} from './motor.js'
import {movement} from './motion.js'

function playground(options={}){
  const motor=flightMotor({shapes:[]})
  const motion=movement(motor,{...defaults,windup:.22,stopTime:.68,burstSpeed:45,
    bank:46,turn:6,response:10,boost:86,dive:145,...options})
  const idle={x:0,z:0,lift:0,pitch:0,yaw:0,boost:false}
  const frames=(n,input={},dt=1/60)=>{
    let state
    for(let i=0;i<n;i++) state=motion.step(dt,{...idle,...input})
    return state
  }
  return {motor,motion,frames,press:input=>motion.prepare({...idle,...input})}
}

test('a tapped dodge remembers its direction through the knee lift and keeps facing the view',()=>{
  const {press,motor,frames}=playground()
  press({x:1})
  const load=frames(12)
  assert.ok(load.windup>.95)
  assert.equal(motor.travel.length(),0)
  assert.equal(frames(2).launch,true)
  assert.ok(motor.travel.x>40)
  const dodge=frames(9)
  assert.equal(dodge.facing,0)
  assert.ok(dodge.lateral>.4&&dodge.prone<.01)
  assert.equal(frames(150).mode,'Hover')
})

test('a bank redirects cruise momentum, then the air brake returns to upright hover',()=>{
  const {frames,motor}=playground()
  frames(120,{boost:true})
  const turn=frames(15,{boost:true,yaw:1.2})
  assert.ok(turn.bank>10)
  assert.ok(Math.abs(motor.travel.length()-52)<.1)
  assert.ok(frames(19).brake>.9)
  assert.equal(frames(100).mode,'Hover')
  assert.ok(Math.abs(turn.pitch)<1)
})

test('pitch follows the flight path while vertical hover stays upright',()=>{
  const {frames}=playground()
  assert.ok(frames(90,{boost:true,pitch:-.7}).pitch>120)
  frames(120)
  assert.ok(Math.abs(frames(90,{lift:-1}).pitch)<1)
})

test('a wall hit has one recoil while the player holds boost against the wall',()=>{
  const tower={x:94,y:440,z:250,w:400,h:120,d:20,player:true,camera:true}
  const motor=flightMotor({shapes:[tower]})
  const motion=movement(motor,{...defaults,burstSpeed:45,turn:10,bank:45,response:10,boost:86,dive:145,stopTime:.68})
  let braces=0,peak=0,prepared=false,state
  for(let frame=0;frame<180;frame++){
    state=motion.step(1/60,{x:0,z:1,lift:0,yaw:0,pitch:0,boost:true})
    if(state.prepare>.3&&motor.travel.length()>40) prepared=true
    if(state.hitAge===0) braces++
    peak=Math.max(peak,state.brace)
  }
  assert.ok(prepared)
  assert.equal(braces,1)
  assert.ok(peak>.9)
  assert.equal(state.mode,'Brace')
  assert.equal(state.brace,0)
})

test('harder landings compress the legs more, then release',()=>{
  function land(speed){
    const {motor,frames}=playground()
    motor.position.y=-19.2+.9+.01
    motor.velocity.y=-speed
    frames(1)
    const peak=frames(7).compression
    assert.equal(frames(55).compression,0)
    return peak
  }
  assert.ok(land(18)>land(5)+.5)
})

test('powered ascent stays upright and steers without adding speed',()=>{
  const {frames,press,motor}=playground({ignition:.42})
  press({lift:1})
  assert.ok(frames(24,{lift:1,boost:true}).verticalLoad>.9)
  assert.equal(motor.travel.length(),0)
  const climb=frames(90,{lift:1,boost:true,pitch:-.8})
  assert.equal(climb.mode,'Ascent')
  assert.ok(climb.pitch<10)
  assert.ok(motor.travel.y>50&&Math.abs(motor.travel.z)<.01)
  const left=frames(60,{lift:1,boost:true,x:-1})
  assert.ok(left.bank< -15&&left.steer<-.9)
  assert.ok(motor.travel.x< -20&&motor.travel.y>40)
  assert.ok(Math.abs(motor.travel.length()-52)<.1)
  assert.equal(frames(120).mode,'Hover')
  assert.ok(Math.abs(left.bank)<.1)
})

test('vertical ignition loads before the burst and releases slowly in both modes',()=>{
  for(const momentum of [true,false]){
    const pg=playground({ignition:.42})
    const input={momentum,lift:1,boost:true}
    pg.press(input)
    let vents=0,launch=-1,state
    for(let frame=0;frame<40;frame++){
      state=pg.frames(1,input)
      if(state.vent) vents++
      if(state.launch){launch=frame;break}
    }
    assert.ok(launch>=25, `${momentum} ignition frames ${launch}`)
    assert.equal(vents,1, `${momentum} vent count ${vents}`)
    assert.ok(state.verticalLoad>.9, `${momentum} load at launch ${state.verticalLoad}`)
    const peakWindup=state.windup,peakLoad=state.verticalLoad
    const next=pg.frames(1,input)
    assert.ok(next.windup<peakWindup&&next.windup>.8, `${momentum} slow release ${next.windup}`)
    assert.ok(next.verticalLoad>.8&&next.verticalLoad<=peakLoad)
  }
})

test('a second press during windup queues in Momentum and restarts in Classic',()=>{
  for(const momentum of [true,false]){
    const {press,frames}=playground()
    const forward={momentum,z:1}
    frames(60,forward)
    press(forward)
    const early=frames(6,forward)
    assert.equal(early.mode,'Windup')
    assert.ok(early.windup>.4, `${momentum} early windup ${early.windup}`)
    const side={momentum,x:1}
    press(side)
    let state,launch=-1
    for(let frame=0;frame<30;frame++){
      state=frames(1,side)
      if(frame===0){
        assert.equal(state.mode,'Windup')
        assert.ok(state.windup>=early.windup-.01, `${momentum} windup snapped ${early.windup} -> ${state.windup}`)
      }
      if(state.launch){launch=frame;break}
      assert.equal(state.mode,'Windup')
    }
    if(momentum){
      assert.equal(launch,7)
      assert.ok(state.dash.z<-.99)
      for(let i=0;i<5;i++){
        state=frames(1,side)
        assert.equal(state.launch,i===4)
      }
    }else assert.ok(launch>=12, 'Classic restarts the full windup')
    assert.ok(state.dash.x>.99&&Math.abs(state.dash.z)<.01, `${momentum} dash ${state.dash.toArray()}`)
    assert.ok(frames(1,side).windup<1, `${momentum} release starts after launch`)
    // A later tap still reaches the full pose and gets its own impulse.
    frames(45,forward)
    assert.ok(frames(1,forward).windup<.02, `${momentum} release settled`)
    press(forward)
    let peak=0
    launch=-1
    for(let frame=0;frame<30;frame++){
      state=frames(1,forward)
      peak=Math.max(peak,state.windup)
      if(state.launch) launch=frame
    }
    assert.ok(peak>.95, `${momentum} second tap windup ${peak}`)
    assert.ok(launch>=0, `${momentum} second tap fires`)
  }
})

test('every Shift press winds up and releases from hover, W and forward flight in both modes',()=>{
  for(const momentum of [true,false]){
    const cases=[
      ['hover',()=>{},{}],
      ['W',pg=>pg.frames(60,{momentum,z:1}),{z:1}],
      ['flight',pg=>pg.frames(60,{momentum,z:1,boost:true}),{z:1,boost:true}]
    ]
    for(const [label,warm,extra] of cases){
      const pg=playground()
      const input={momentum,...extra}
      warm(pg)
      assert.equal(pg.frames(1,input).burstAge,Infinity)
      pg.press(input)
      let peak=0,launch=-1,state
      for(let frame=0;frame<50;frame++){
        state=pg.frames(1,input)
        peak=Math.max(peak,state.windup)
        if(state.launch){launch=frame;break}
      }
      assert.ok(peak>.95, `${momentum} ${label} windup peak ${peak}`)
      assert.ok(launch>=0, `${momentum} ${label} launches`)
      assert.equal(state.burstAge,0, `${momentum} ${label} burstAge at launch`)
      assert.ok(state.windup>.95, `${momentum} ${label} launches at full windup`)
      const next=pg.frames(1,input)
      assert.ok(next.windup<peak&&next.windup>0, `${momentum} ${label} release ${next.windup}`)
      assert.ok(Math.abs(next.burstAge-1/60)<1e-9)
      assert.ok(pg.frames(60,input).windup<.02, `${momentum} ${label} release settles`)
    }
  }
})

test('forward boost keeps its speed and prone pose through a windup',()=>{
  for(const momentum of [true,false]){
    const pg=playground()
    const input={momentum,z:1,boost:true}
    pg.frames(45,input)
    const start=pg.frames(1,input)
    assert.ok(start.prone>.9, `${momentum} prone before ${start.prone}`)
    const before=pg.motor.travel.length()
    pg.press(input)
    let minSpeed=Infinity,minProne=1,launched=false,state
    for(let frame=0;frame<30;frame++){
      state=pg.frames(1,input)
      if(state.mode==='Windup'){
        minSpeed=Math.min(minSpeed,pg.motor.travel.length())
        minProne=Math.min(minProne,state.prone)
        if(momentum) assert.equal(pg.motor.phase,'Boost', `${momentum} phase changed to ${pg.motor.phase}`)
      }
      if(state.launch){
        launched=true
        assert.ok(state.prone>.9, `${momentum} prone at launch ${state.prone}`)
      }
    }
    assert.ok(launched, `${momentum} launches`)
    assert.ok(minSpeed>=before*.99, `${momentum} speed ${before} dipped to ${minSpeed}`)
    assert.ok(minProne>.95, `${momentum} prone dipped to ${minProne}`)
  }
})

test('windup and release stay visible at low frame rates',()=>{
  for(const momentum of [true,false]){
    for(const dt of [1/15,1/10]){
      const pg=playground()
      const input={momentum,z:1}
      pg.frames(Math.round(.5/dt),input,dt)
      pg.press(input)
      let peak=0,launch=-1,state
      for(let frame=0;frame<10;frame++){
        state=pg.frames(1,input,dt)
        peak=Math.max(peak,state.windup)
        if(state.launch){launch=frame;break}
        assert.equal(state.mode,'Windup')
        assert.ok(state.windup>0, `${momentum} ${dt} no windup frame ${frame}`)
      }
      assert.ok(launch>=1, `${momentum} ${dt} spent a frame winding up (${launch})`)
      assert.ok(peak>.9, `${momentum} ${dt} peak ${peak}`)
      assert.ok(state.windup>.9, `${momentum} ${dt} launch windup ${state.windup}`)
      const release=pg.frames(1,input,dt)
      assert.ok(release.windup<peak&&release.windup>.05, `${momentum} ${dt} release ${release.windup}`)
    }
    // A windup shorter than one low-fps frame still shows before the impulse.
    const fast=playground({windup:.05})
    const input={momentum}
    fast.press(input)
    const wind=fast.frames(1,input,.1)
    assert.equal(wind.mode,'Windup')
    assert.ok(wind.windup>.9, `${momentum} short windup ${wind.windup}`)
    assert.equal(wind.launch,false, `${momentum} short windup waits a frame`)
    const fire=fast.frames(1,input,.1)
    assert.equal(fire.launch,true, `${momentum} short windup fires`)
    assert.equal(fire.burstAge,0)
  }
})

test('a tap keeps its directional impulse in Momentum and Classic',()=>{
  for(const momentum of [true,false]){
    const {press,frames,motor}=playground()
    const view={momentum,z:1,yaw:.6,pitch:.3}
    press(view)
    let state
    for(let frame=0;frame<20;frame++){
      state=frames(1,view)
      if(state.launch) break
    }
    assert.equal(state.launch,true)
    assert.ok(state.dash.x>.45&&state.dash.y>.25&&state.dash.z<-.7, `${momentum} dash ${state.dash.toArray()}`)
    const travel=motor.travel.clone().normalize()
    assert.ok(travel.dot(state.dash)>.99, `${momentum} impulse ${travel.toArray()} vs dash ${state.dash.toArray()}`)
  }
})

test('a refused Momentum burst still winds up and releases without launching',()=>{
  const pg=playground()
  const input={momentum:true,hover:true}
  pg.frames(10,input)
  const heat=pg.motor.heat
  pg.press(input)
  let peak=0,fired=false,state
  for(let frame=0;frame<40;frame++){
    state=pg.frames(1,input)
    peak=Math.max(peak,state.windup)
    if(state.launch) fired=true
  }
  assert.ok(peak>.95, `windup ${peak}`)
  assert.equal(fired,false)
  assert.equal(state.burstAge,Infinity)
  assert.equal(pg.motor.heat,heat)
  assert.equal(state.mode,'Hover')
  assert.ok(state.windup<.02)
})

test('Momentum release runs Brake then Hover and s.brake eases the settle',()=>{
  const pg=playground()
  const cruise={momentum:true,z:1}
  pg.frames(180,cruise)
  assert.ok(pg.motor.travel.length()>12, `cruise speed ${pg.motor.travel.length()}`)
  const release={momentum:true}
  let sawBrake=false,sawHover=false,brakePeak=0,hoverBrake=null,state
  let prevProne=pg.frames(1,cruise).prone,maxProneStep=0
  for(let frame=0;frame<360;frame++){
    state=pg.frames(1,release)
    assert.equal(state.mode,pg.motor.phase, `mode ${state.mode} phase ${pg.motor.phase}`)
    maxProneStep=Math.max(maxProneStep,Math.abs(state.prone-prevProne))
    prevProne=state.prone
    if(pg.motor.phase==='Brake'){
      sawBrake=true
      brakePeak=Math.max(brakePeak,state.brake)
    }
    if(pg.motor.phase==='Hover'){
      if(!sawHover) hoverBrake=state.brake
      sawHover=true
    }
  }
  assert.ok(sawBrake&&sawHover,'release passes through Brake then Hover')
  assert.ok(brakePeak>.5, `brake peak ${brakePeak}`)
  assert.ok(hoverBrake!==null&&hoverBrake<brakePeak)
  assert.equal(state.mode,'Hover')
  assert.ok(state.brake<.02, `brake settled ${state.brake}`)
  assert.ok(state.prone<.05, `prone settled ${state.prone}`)
  assert.ok(maxProneStep<.2, `prone stepped ${maxProneStep}`)
  assert.ok(pg.motor.travel.length()<2, `speed ${pg.motor.travel.length()}`)
})

test('Momentum sends a tapped launch through the battery, then brakes and settles into hover',()=>{
  const {motor,press,frames}=playground({battery:true})
  const input={momentum:true}
  const start=motor.position.clone()
  frames(60,input)
  assert.deepEqual(motor.position,start)
  press(input)
  assert.equal(frames(12,input).mode,'Windup')
  assert.equal(frames(2,input).launch,true)
  assert.equal(motor.surge.length(),0)
  assert.ok(motor.energy<1 && motor.heat>0)
  const afterLaunch=motor.position.z
  // The burst carries the suit before the auto-brake catches it.
  frames(20,input)
  assert.ok(motor.position.z<afterLaunch-3, `coasted ${afterLaunch-motor.position.z}`)
  let sawBrake=false,sawHover=false,state
  for(let frame=0;frame<360;frame++){
    state=frames(1,input)
    if(motor.phase==='Brake') sawBrake=true
    if(motor.phase==='Hover') sawHover=true
  }
  assert.ok(sawBrake&&sawHover,'release passes through Brake then Hover')
  assert.equal(state.mode,'Hover')
  assert.ok(state.brake<.02)
  assert.ok(motor.travel.length()<2)
  const settled=motor.position.clone()
  frames(30,input)
  assert.ok(motor.position.distanceTo(settled)<1)
  motor.reset()
  assert.equal(motor.energy,1)
  assert.equal(motor.heat,0)
  assert.equal(motor.active,false)
  assert.deepEqual(motor.position,start)
})

test('free fall follows velocity while the camera turns, then releases into redirect',()=>{
  const {frames,motor}=playground()
  const drive={momentum:true,z:1}
  frames(180,drive)
  const fall={...drive,drift:true,yaw:Math.PI/2,pitch:.8}
  const entry=frames(10,fall)
  assert.ok(entry.fall>entry.fallLegs && entry.fallLegs>0)
  const dropping=frames(70,fall)
  assert.ok(dropping.pitch>80 && Math.abs(dropping.facing)<.01)
  assert.ok(motor.travel.y< -20 && motor.thrust===0)
  const recovery=frames(30,{...drive,yaw:fall.yaw})
  assert.ok(recovery.fall<.01 && recovery.facing>1)
})

test('spin chains one more turn without changing drift, position or heading',()=>{
  const a=playground({spinTime:.8}), b=playground()
  const drive={momentum:true,z:1}
  for(const pg of [a,b]) pg.frames(150,drive)
  const drift={...drive,drift:true,yaw:1}
  a.motion.spin()
  assert.ok(Math.abs(a.frames(24,drift).spin-.5)<1e-6)
  a.motion.spin()
  assert.ok(Math.abs(a.frames(48,drift).spin-.5)<1e-6)
  const end=a.frames(25,drift), control=b.frames(97,drift)
  assert.equal(end.spin,1)
  assert.equal(end.mode,'Free fall')
  assert.equal(end.facing,control.facing)
  assert.deepEqual(a.motor.position,b.motor.position)
  assert.deepEqual(a.motor.travel,b.motor.travel)
})

test('solo spin follows Shift timing without firing, combined input keeps one real burst',()=>{
  const shift=playground(), spin=playground()
  const input={momentum:true}
  shift.press(input)
  spin.motion.spin()
  for(let i=0;i<50;i++){
    const a=shift.frames(1,input), b=spin.frames(1,input)
    assert.equal(b.spinWindup,a.windup)
    assert.equal(b.spinBurstAge,a.burstAge)
    assert.equal(b.launch,false)
    assert.equal(spin.motor.heat,0)
    assert.equal(spin.motor.travel.length(),0)
  }
  for(const first of ['spin','shift']){
    const both=playground()
    if(first==='spin') both.motion.spin()
    both.press(input)
    if(first==='shift') both.motion.spin()
    const release=both.frames(14,input)
    assert.equal(release.launch,true)
    assert.equal(release.spinBurstAge,Infinity)
    assert.equal(release.spinWindup,0)
    assert.ok(release.spin>0&&release.spin<1)
  }
})

test('the default spin peaks at Shift release and settles after 0.4 seconds',()=>{
  for(const fps of [30,60,120]){
    const {motion,frames}=playground()
    motion.spin()
    let previous=0
    const speeds=[]
    for(let i=0;i<fps*.4;i++){
      const {turn}=frames(1,{},1/fps)
      speeds.push((turn-previous)*fps)
      previous=turn
    }
    const peak=Math.max(...speeds)
    const peakTime=(speeds.indexOf(peak)+.5)/fps
    assert.ok(peakTime>=.18&&peakTime<=.22)
    assert.ok(speeds.every(v=>v>0))
    assert.ok(speeds[0]<peak*.05&&speeds.at(-1)<peak*.05)
    assert.equal(previous,1)
  }
})

test('in a powered bend, timing the burst and spinning tighten the exit',()=>{
  function corner(pressAt,spin=false){
    const pg=playground()
    pg.motor.velocity.z=pg.motor.travel.z=-60
    const input={momentum:true,z:1,yaw:Math.PI/2}
    if(spin) pg.motion.spin()
    for(let frame=0;frame<60;frame++){
      if(frame===pressAt) pg.press(input)
      pg.frames(1,{...input,boost:frame>=pressAt+14})
      const v=pg.motor.travel
      if(Math.atan2(v.x,-v.z)>=85*Math.PI/180) return frame
    }
    assert.fail('missed the exit')
  }
  const held=corner(-60), cruise=corner(Infinity), timed=corner(15)
  assert.ok(cruise<held)
  assert.ok(timed<cruise&&timed<corner(0))
  assert.ok(corner(15,true)<timed)
})

test('a warm re-press fires quickly even after a long hold, then returns to normal timing',()=>{
  const pg=playground()
  const forward={momentum:true,z:1}
  pg.frames(90,{...forward,boost:true})
  pg.frames(6,forward)
  pg.press(forward)
  assert.equal(pg.frames(4,forward).launch,false)
  assert.equal(pg.frames(1,forward).launch,true)
  pg.frames(75,forward)
  pg.press(forward)
  assert.equal(pg.frames(5,forward).launch,false)
  assert.equal(pg.frames(9,forward).launch,true)
})

test('overheating blocks the buffered boost and cutting thrust clears both taps',()=>{
  for(const cut of [true,false]){
    const pg=playground({heatEnabled:true,cooling:5})
    const forward={momentum:true,z:1}
    pg.motor.heat=.95
    pg.press(forward)
    pg.press(forward)
    let count=0
    for(let i=0;i<40;i++) if(pg.frames(1,{...forward,drift:cut&&i===0}).launch) count++
    assert.equal(count,cut?0:1)
    assert.equal(pg.motor.hot,!cut)
  }
})

test('fast cruise keeps the pilot extended until braking leads the pitch change',()=>{
  const {frames}=playground()
  const drive={momentum:true,z:1}
  frames(120,{...drive,boost:true})
  const cruise=frames(36,drive)
  assert.ok(cruise.pitch>75 && cruise.brake===0)
  const release={momentum:true}
  const catchAir=frames(4,release)
  assert.ok(catchAir.brake>.4 && catchAir.pitch>60)
  assert.ok(frames(20,release).pitch<10)
  const settled=frames(90,release)
  assert.ok(settled.mode==='Hover' && Math.abs(settled.pitch)<1 && settled.brake<.01)
})
