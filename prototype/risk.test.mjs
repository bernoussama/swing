import test from 'node:test'
import assert from 'node:assert/strict'
import {flightMotor} from './motor.js'
import {risk,riskDefaults} from './risk.js'
import {levels} from './momentum.js'

test('a clean flyby rewards once on exit, a scrape cancels the pass',()=>{
  const k={...riskDefaults,...levels.Hard}
  const motor=flightMotor({shapes:[{x:0,y:50,z:0,w:10,h:30,d:8,yaw:0,player:true}]})
  motor.position.set(8,50,10)
  motor.travel.z=-40
  motor.heat=.7
  motor.energy=.25
  const run=risk(motor)
  for(let z=9;z>=-10;z--){
    motor.position.z=z
    run.step(1/40,k)
    if(z>=-4) assert.equal(run.state.passes,0)
  }
  assert.equal(run.state.passes,1)
  assert.ok(Math.abs(motor.heat-.52)<1e-6)
  assert.equal(motor.energy,.43)
  run.step(1,k)
  for(let z=-9;z<=10;z++){
    motor.position.z=z
    motor.blocked=z===0
    run.step(1/40,k)
  }
  assert.equal(run.state.passes,1)
})

test('spin protects a glancing blow only, pack burns then explodes once',()=>{
  const motor=flightMotor({shapes:[]})
  const hit=(speed,slide,spin)=>{
    const run=risk(motor)
    motor.impact={speed}
    motor.travel.x=slide
    run.step(.016,riskDefaults,spin)
    return run
  }
  assert.equal(hit(10,0,false).state.damage,0)
  assert.ok(Math.abs(hit(20,50,true).state.damage/hit(20,50,false).state.damage-.3)<1e-6)
  const run=hit(70,0,true)
  assert.ok(run.state.burning)
  const first=run.state.loss
  assert.ok(run.step(.016,riskDefaults).exploded)
  assert.equal(first+run.state.loss,1)
  assert.equal(run.state.hitAge,0)
  assert.equal(run.state.burning,false)
  assert.equal(run.step(.016,riskDefaults).exploded,false)
  assert.equal(run.state.damage,1)
})

test('a failed pack still allows flight with reduced acceleration',()=>{
  function speed(damage){
    const motor=flightMotor({shapes:[]})
    for(let i=0;i<60;i++) motor.step(1/60,{momentum:true,z:1,damage})
    return motor.travel.length()
  }
  const offline=speed(1), burning=speed(.76)
  assert.ok(offline>0&&offline<burning&&burning<speed(0))
})
