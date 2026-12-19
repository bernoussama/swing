import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {flightMotor} from './motor.js'

// A starting roof (top at y=460, centred on the spawn column) and a tower
// 30 m ahead of it to the north (-Z), 400 m wide, 20 m deep, rising to y=500.
const shape = (x, y, z, w, h, d, extra = {}) =>
  ({x, y, z, w, h, d, yaw: 0, r: 0, slope: 0, tag: 'building', grip: true, roof: true, camera: true, player: true, ...extra})
const world = () => ({shapes: [shape(94, 459, 294, 40, 2, 40), shape(94, 440, 250, 400, 120, 20)]})
const fly = (motor, seconds, input, settings) => {
  for (let i = 0; i < seconds * 60; ++i) motor.step(1 / 60, input, settings)
}
const horizontal = v => Math.hypot(v.x, v.z)

test('spawns above the starting roof, facing -Z, and hovers with no input', () => {
  const motor = flightMotor(world())
  assert.ok(Math.abs(motor.position.x - 94) < 1e-6 && Math.abs(motor.position.z - 294) < 1e-6)
  assert.ok(motor.position.y > 460.9 && motor.position.y < 463, String(motor.position.y))
  assert.equal(motor.yaw, 0)
  const start = motor.position.clone()
  fly(motor, 2, {})
  assert.ok(motor.position.distanceTo(start) < 1e-6)
  assert.equal(motor.velocity.length(), 0)
})

test('yaw 0 flies -Z, positive yaw turns toward +X, x is right', () => {
  const motor = flightMotor(world())
  fly(motor, 0.5, {z: 1})
  assert.ok(motor.velocity.z < -5 && Math.abs(motor.velocity.x) < 1e-6)
  motor.reset()
  fly(motor, 0.5, {z: 1, yaw: Math.PI / 2})
  assert.ok(motor.velocity.x > 5 && Math.abs(motor.velocity.z) < 1e-6)
  motor.reset()
  fly(motor, 0.5, {x: 1})
  assert.ok(motor.velocity.x > 5)
})

test('diagonal keys are normalised and speed settles at speed / boostSpeed', () => {
  const motor = flightMotor(world())
  // Yaw pi faces +Z, away from the tower, so nothing slows the flight.
  const away = {x: 1, z: 1, yaw: Math.PI}
  fly(motor, 0.5, away)
  assert.ok(horizontal(motor.velocity) < 20)
  fly(motor, 3, away)
  assert.ok(Math.abs(horizontal(motor.velocity) - 20) < .2, String(horizontal(motor.velocity)))
  assert.ok(motor.velocity.x < 0 && motor.velocity.z > 0)
  motor.reset()
  fly(motor, 3, {boost: true, yaw: Math.PI})   // shift alone boosts, here toward +Z
  assert.ok(Math.abs(motor.velocity.z - 52) < .5, String(motor.velocity.z))
})

test('pitch aims the flight and lift climbs at the climb rate', () => {
  const motor = flightMotor(world())
  fly(motor, 3, {z: 1, pitch: Math.PI / 6})
  assert.ok(Math.abs(motor.velocity.y - 10) < .2)
  motor.reset()
  fly(motor, 3, {lift: 1})
  assert.ok(Math.abs(motor.velocity.y - 14) < .2)
  assert.ok(motor.position.y > 480)
})

test('release brakes smoothly to a hover and thrust stays in 0..1', () => {
  const motor = flightMotor(world())
  let peak = 0
  for (let i = 0; i < 180; ++i) {
    motor.step(1 / 60, {z: 1, boost: true})
    assert.ok(motor.thrust >= 0 && motor.thrust <= 1)
    peak = motor.thrust
  }
  let previous = motor.velocity.length()
  for (let i = 0; i < 360; ++i) {
    motor.step(1 / 60, {})
    const speed = motor.velocity.length()
    assert.ok(speed <= previous + 1e-9)
    previous = speed
  }
  assert.ok(previous < .05)
  assert.ok(motor.thrust < peak && motor.thrust >= 0)
})

test('the tower stops the flight, then the body slides along it', () => {
  const motor = flightMotor(world())
  motor.reset()
  // Gain height to the tower's band first, then fly into its face (z=260) at an angle.
  fly(motor, 6, {z: 1, boost: true, yaw: -.5})
  assert.ok(motor.position.z > 260 + .3, String(motor.position.z))
  const along = motor.position.x
  fly(motor, 1, {z: 1, boost: true, yaw: -.5})
  assert.ok(motor.position.x < along - 5, 'slides toward -X along the face')
  assert.ok(motor.position.z > 260 + .3)
})

test('descending lands the feet on the roof instead of passing through', () => {
  const motor = flightMotor(world())
  fly(motor, 4, {lift: -1})
  assert.ok(Math.abs(motor.position.y - (460 + .9)) < .01)
  assert.equal(motor.velocity.y, 0)
})

test('the street is a floor', () => {
  const motor = flightMotor({shapes: []})
  fly(motor, 40, {lift: -1})
  assert.ok(Math.abs(motor.position.y - (-19.2 + .9)) < .01)
})

test('camera is pulled in before a wall and left alone in open air', () => {
  const motor = flightMotor(world())
  const target = new Vector3(94, 470, 270), open = new Vector3(94, 470, 290)
  assert.ok(motor.camera(target, open).distanceTo(open) < 1e-6)
  const behind = new Vector3(94, 470, 230)         // inside the tower's far side
  const fixed = motor.camera(target, behind)
  assert.ok(fixed.z > 260 && fixed.z < 270, fixed.z)
})

test('a burst carries the body, then fades back to a hover', () => {
  const motor = flightMotor(world())
  const start = motor.position.clone()
  motor.burst(new Vector3(1, 0, 0), 40)
  fly(motor, 0.25, {})
  assert.ok(motor.position.x - start.x > 5, String(motor.position.x - start.x))
  fly(motor, 3, {})
  assert.ok(motor.surge.length() < .05 && motor.velocity.length() < .05)
})

test('a burst into the tower stops at its face', () => {
  const motor = flightMotor(world())
  motor.burst(new Vector3(0, 0, -1), 150)
  fly(motor, 1, {})
  // Tower face at z = 260; the body is 0.35 m in radius.
  assert.ok(motor.position.z > 260 + .3, String(motor.position.z))
  assert.ok(motor.surge.z > -1e-3, String(motor.surge.z))
})

test('reach measures the distance to the tower along a ray', () => {
  const motor = flightMotor(world())
  const d = motor.reach(motor.position, new Vector3(0, 0, -1), 200)
  assert.ok(Math.abs(d - (motor.position.z - 260)) < .2, String(d))
  assert.equal(motor.reach(motor.position, new Vector3(0, 1, 0), 30), 30)
})

test('the suit skims the water and can still land on a deck above it',()=>{
  const motor=flightMotor({shapes:[shape(0,0,0,15,1,15)],waterAt:()=>true})
  motor.position.set(20,-19,0)
  fly(motor,1,{lift:-1})
  assert.ok(Math.abs(motor.position.y-(-22.2+.42+.9))<.001)
  assert.equal(motor.grounded,false)
  motor.position.set(0,4,0)
  fly(motor,1,{lift:-1})
  assert.ok(Math.abs(motor.position.y-1.4)<.01)
  assert.equal(motor.grounded,true)
})

test('wall impact reports surface, normal and pre-clip speed, then stays quiet while pressed', () => {
  const motor = flightMotor(world())
  const hits = []
  for (let i = 0; i < 120; ++i) {
    motor.step(1 / 60, {boost: true})
    if (motor.impact) hits.push(motor.impact)
  }
  assert.equal(hits.length, 1)
  const hit = hits[0]
  assert.ok(hit.point instanceof Vector3 && hit.normal instanceof Vector3)
  assert.ok(Math.abs(hit.point.z - 260) < 1e-6, String(hit.point.z))
  assert.ok(Math.abs(hit.point.x - 94) < 1e-3, String(hit.point.x))
  assert.ok(Math.abs(hit.normal.z - 1) < 1e-9 && Math.abs(hit.normal.length() - 1) < 1e-9)
  assert.ok(hit.speed > 45 && hit.speed <= 52.1, String(hit.speed))
  assert.equal(motor.blocked, true)
  // Releasing lets the body off the wall and clears the contact.
  motor.step(1 / 60, {})
  assert.equal(motor.impact, null)
  assert.equal(motor.blocked, false)
  // Pressing back in is a new contact.
  let again = null
  for (let i = 0; i < 10 && !again; ++i) {
    motor.step(1 / 60, {boost: true})
    again = motor.impact
  }
  assert.ok(again && again.speed > 0 && Math.abs(again.point.z - 260) < 1e-6)
  assert.equal(motor.blocked, true)
})

test('holding boost keeps one wall contact across frame rates', () => {
  for (const hz of [10, 30, 60, 120, 240, 360]) {
    const motor = flightMotor(world())
    let hits = 0
    for (let i = 0; i < hz * 3; ++i) {
      motor.step(1 / hz, {boost: true})
      if (motor.impact) ++hits
      if (hits) assert.ok(motor.blocked, `lost contact at ${hz} Hz`)
    }
    assert.equal(hits, 1)
  }
})

test('pushing into a ceiling reports one blocked ceiling impact', () => {
  const motor = flightMotor({shapes: [shape(94, 459, 294, 40, 2, 40), shape(94, 466, 294, 20, 1, 20)]})
  const hits = []
  for (let i = 0; i < 120; ++i) {
    motor.step(1 / 60, {lift: 1})
    if (i < 19) assert.equal(motor.blocked, false)
    if (motor.impact) hits.push(motor.impact)
  }
  assert.equal(hits.length, 1)
  assert.ok(Math.abs(hits[0].point.y - 465.5) < 1e-6, String(hits[0].point.y))
  assert.ok(Math.abs(hits[0].normal.y + 1) < 1e-9)
  assert.ok(hits[0].speed > 5 && hits[0].speed < 14.1, String(hits[0].speed))
  assert.equal(motor.blocked, true)
})

test('landing on a roof reports one upward impact and does not block', () => {
  const motor = flightMotor(world())
  const hits = []
  for (let i = 0; i < 240; ++i) {
    motor.step(1 / 60, {lift: -1})
    assert.equal(motor.blocked, false)
    if (motor.impact) hits.push(motor.impact)
  }
  assert.equal(hits.length, 1)
  assert.ok(Math.abs(hits[0].point.y - 460) < 1e-6, String(hits[0].point.y))
  assert.ok(Math.abs(hits[0].normal.y - 1) < 1e-9)
  assert.ok(hits[0].speed > 5 && hits[0].speed <= 14.01, String(hits[0].speed))
})

test('the street reports one floor impact and the water skim reports none', () => {
  const street = flightMotor({shapes: []})
  const hits = []
  for (let i = 0; i < 2400; ++i) {
    street.step(1 / 60, {lift: -1})
    assert.equal(street.blocked, false)
    if (street.impact) hits.push(street.impact)
  }
  assert.equal(hits.length, 1)
  assert.ok(Math.abs(hits[0].point.y - (-19.2)) < 1e-6)
  assert.ok(Math.abs(hits[0].normal.y - 1) < 1e-9)
  assert.ok(Math.abs(hits[0].speed - 14) < .2, String(hits[0].speed))

  const water = flightMotor({shapes: [], waterAt: () => true})
  for (let i = 0; i < 2400; ++i) {
    water.step(1 / 60, {lift: -1})
    assert.equal(water.impact, null)
    assert.equal(water.blocked, false)
  }
  assert.ok(Math.abs(water.position.y - (-22.2 + .42 + .9)) < .001)
})

test('the strongest new contact wins when one step hits a wall and a roof', () => {
  const motor = flightMotor({shapes: [shape(94, 459, 294, 40, 2, 40), shape(94, 500, 293.1, 40, 80, .4)]})
  motor.position.set(94, 460.95, 294)
  motor.velocity.set(0, -10, -200)
  motor.step(1 / 60, {})
  assert.ok(motor.impact)
  assert.ok(Math.abs(motor.impact.normal.z - 1) < 1e-9)
  assert.ok(Math.abs(motor.impact.point.z - 293.3) < 1e-6)
  assert.ok(Math.abs(motor.impact.speed - 190.25) < 1, String(motor.impact.speed))
  assert.equal(motor.blocked, true)
  assert.ok(motor.position.y < 461, 'also settled onto the roof')
})

test('reset clears impact and blocked and re-arms contact', () => {
  const motor = flightMotor(world())
  let hit = null
  for (let i = 0; i < 120 && !hit; ++i) {
    motor.step(1 / 60, {boost: true})
    hit = motor.impact
  }
  assert.ok(hit && motor.blocked)
  motor.reset()
  assert.equal(motor.impact, null)
  assert.equal(motor.blocked, false)
  let again = null
  for (let i = 0; i < 120 && !again; ++i) {
    motor.step(1 / 60, {boost: true})
    again = motor.impact
  }
  assert.ok(again && again.speed > 45)
  assert.equal(motor.blocked, true)
})

test('fast W launch clears the starting roof before following downward aim', () => {
  const motor = flightMotor({shapes: [shape(94, 459, 294, 40, 2, 40)]})
  const start = motor.position.y
  const input = {momentum:true, z:1, pitch:-.4}
  fly(motor, 1, input)
  assert.equal(motor.position.y, start)
  assert.ok(motor.travel.length() > 20)
  fly(motor, .5, input)
  assert.ok(motor.position.z < 274 && motor.travel.y < -5)
})
