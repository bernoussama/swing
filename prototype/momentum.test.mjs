import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {boostStatus, burstPercent, accelerate, levels, momentumDefaults, ready, tuning} from './momentum.js'

const k = {...momentumDefaults, battery:true}

test('battery is off by default and disabling it immediately restores thrust', () => {
  assert.equal(momentumDefaults.battery, false)
  const m = fresh(new Vector3(), {energy:0, empty:true})
  accelerate(m, 1/60, {dash:new Vector3(0,0,-1)}, momentumDefaults)
  assert.ok(m.fired && !m.empty && m.heat > 0)
  fly(m, 30, {z:1}, {settings:momentumDefaults})
  assert.equal(m.energy, 1)
  assert.equal(m.phase, 'Cruise')
  fly(m, 1, {z:1})
  assert.ok(m.energy < 1)
})

// fresh: already flying. rest: first frame after spawn, no jet has fired yet.
const fresh = (velocity = new Vector3(), patch = {}) =>
  ({velocity: velocity.clone(), ...ready, active: true, ...patch})
const rest = (patch = {}) => ({velocity: new Vector3(), ...ready, ...patch})
// Advance in whole frames and integrate displacement. settings relaxes a tuning
// value when a test isolates one force.
function fly(m, seconds, input, {dt = 1 / 60, settings = k} = {}) {
  let x = 0, y = 0, z = 0
  for (let i = 0, n = Math.max(1, Math.round(seconds / dt)); i < n; ++i) {
    accelerate(m, dt, input, settings)
    x += m.velocity.x * dt; y += m.velocity.y * dt; z += m.velocity.z * dt
  }
  return {x, y, z}
}
const heading = v => Math.atan2(v.x, -v.z)

test('flight starts with upstream gravity and valid debug defaults', () => {
  assert.equal(ready.phase, 'Ready')
  assert.equal(ready.coast, 0)
  assert.equal(k.gravity, 23.5)
  for (const [key, , value, min, max, step] of tuning) {
    assert.equal(k[key], value)
    assert.ok(value >= min && value <= max && step > 0, key)
  }
})

test('W launch from a roof holds altitude while visibly powered at low speed', () => {
  // Looking level or slightly down at launch must not push the suit into the
  // roof while it is still too slow for lift; the jets carry it instead.
  for (const pitch of [0, -0.05, -0.2, -0.4]) {
    const m = rest()
    const flight = fly(m, 0.5, {z: 1, pitch})
    assert.ok(-m.velocity.z >= 17 && -m.velocity.z < k.stall, `forward at pitch ${pitch}: ${m.velocity.z}`)
    assert.ok(m.velocity.y > -1e-6 && flight.y > -1e-6, `no initial fall at pitch ${pitch}`)
    assert.equal(m.phase, 'Cruise')
    assert.ok(m.thrust > 0, `powered at pitch ${pitch}: ${m.thrust}`)
  }
  // Even from rest, W shows jet power before the wings have any authority.
  const low = rest()
  accelerate(low, 1 / 60, {z: 1}, k)
  assert.equal(low.phase, 'Cruise')
  assert.ok(low.thrust > 0, `low speed thrust ${low.thrust}`)
  // Looking up still climbs from launch.
  const up = rest()
  fly(up, 1, {z: 1, pitch: 0.25})
  assert.ok(up.velocity.y > 0.5, String(up.velocity.y))
  // Above stall speed the view pitch steers down again.
  const fast = fresh(new Vector3(0, 0, -30))
  fly(fast, 0.5, {z: 1, pitch: -0.25})
  assert.ok(fast.velocity.y < -4, String(fast.velocity.y))
  assert.equal(fast.phase, 'Cruise')
})

test('low speed control: thrusters turn, strafe and reverse; release auto-hovers', () => {
  // Three m/s is far below stall, yet thrusting toward the aim turns quickly.
  const slow = fresh(new Vector3(0, 0, -3))
  fly(slow, 0.3, {z: 1, yaw: Math.PI / 2})
  assert.ok(heading(slow.velocity) > 0.9, `heading ${heading(slow.velocity)}`)
  // Strafing from rest holds altitude.
  const strafe = rest()
  const s = fly(strafe, 0.5, {x: 1})
  assert.ok(strafe.velocity.x > 5 && Math.abs(s.y) < 1e-6)
  assert.equal(strafe.phase, 'Strafe')
  assert.ok(strafe.thrust > 0)
  // S mirrors W, including thrust, energy use and boost.
  for(const boost of [false,true]){
    const forward=rest(), backward=rest()
    const yaw=.6
    const a=fly(forward,1,{z:1,yaw,boost})
    const b=fly(backward,1,{z:-1,yaw,boost})
    assert.equal(backward.phase,boost?'Boost':'Reverse')
    assert.ok(b.z>0 && Math.abs(b.y)<1e-6)
    assert.ok(Math.hypot(a.x+b.x,a.z+b.z)<1e-6)
    assert.equal(backward.thrust,forward.thrust)
    assert.ok(Math.abs(backward.energy-forward.energy)<1e-9)
  }
  // Releasing a slow launch no longer stalls: it brakes, then hovers.
  const drift = rest()
  fly(drift, 0.05, {z: 1})
  assert.equal(drift.phase, 'Cruise')
  assert.ok(drift.velocity.length() > 2)
  accelerate(drift, 1 / 60, {}, k)
  assert.equal(drift.phase, 'Brake')
  assert.ok(drift.thrust > 0)
  const release = fly(drift, 0.5, {})
  assert.equal(drift.phase, 'Hover')
  assert.ok(drift.velocity.length() < 1.2, String(drift.velocity.length()))
  assert.ok(Math.abs(release.y) < 1e-6 && drift.thrust > 0)
})

test('turning is speed dependent: capped below stall, wider when fast', () => {
  const settings = {...k, gravity: 0, drive: 0, pickup: 0, cruiseTurn: 0}
  const rate = (input, speed) => {
    const m = fresh(new Vector3(0, 0, -speed))
    fly(m, 0.05, {yaw: Math.PI / 2, ...input}, {dt: 1 / 120, settings})
    return heading(m.velocity) / 0.05
  }
  // Thrust vectoring keeps low speed at the full stall-speed rate...
  const low = rate({z: 1}, 3), stall = rate({z: 1}, k.stall)
  assert.ok(Math.abs(low - k.turnForce / k.stall) < 0.06, String(low))
  assert.ok(Math.abs(stall - low) < 0.01)
  // ...while an unpowered fall has no free steering or lifted gravity.
  const fall = fresh(new Vector3(0, 0, -30), {energy: 0, empty: true})
  fly(fall, 0.2, {yaw: Math.PI / 2, pitch: 1})
  assert.ok(Math.abs(fall.velocity.x) < 1e-9 && fall.velocity.z < 0, `fall heading ${heading(fall.velocity)}`)
  assert.ok(fall.velocity.y < 0, `fall sinks under gravity: ${fall.velocity.y}`)
  // Above stall the turn rate drops as 1 / speed, so the radius grows.
  const mid = rate({z: 1}, 30), fast = rate({z: 1}, 52)
  assert.ok(Math.abs(mid - k.turnForce / 30) < 0.05, String(mid))
  assert.ok(Math.abs(fast - k.turnForce / 52) < 0.05, String(fast))
  assert.ok(fast < mid * 0.7 && mid < stall * 0.75)
  assert.ok(52 / fast > 2 * (30 / mid))
  // Turning stops on the aim instead of overshooting.
  const m = fresh(new Vector3(0, 0, -30))
  fly(m, 1, {yaw: 0.2, z: 1}, {dt: 1 / 120, settings})
  assert.ok(m.velocity.angleTo(new Vector3(Math.sin(0.2), 0, -Math.cos(0.2))) < 1e-6)
})

test('dive steepens and gains speed, then climb or a pulled-up view recovers', () => {
  const m = fresh(new Vector3(0, 0, -24))
  fly(m, 0.8, {lift: -1})
  assert.equal(m.phase, 'Dive')
  assert.equal(m.energy, 1) // engines off: the battery recharges
  assert.ok(m.velocity.length() > 30, String(m.velocity.length()))
  assert.ok(m.velocity.y < -25, String(m.velocity.y))
  assert.ok(Math.abs(m.velocity.y) > 3 * Math.abs(m.velocity.z), 'dive is steeper than the glide')
  const before = m.velocity.y
  fly(m, 2, {lift: 1})
  assert.equal(m.phase, 'Climb')
  assert.ok(m.velocity.y > 10 && m.velocity.y > before + 45, `vy ${m.velocity.y}`)
  assert.ok(m.energy < 1, 'climbing spends battery')
  const p = fresh(new Vector3(0, -30, -10))
  fly(p, 1, {z: 1, pitch: 0.8})
  assert.equal(p.phase, 'Cruise')
  assert.ok(p.velocity.y > 10, `pitch pull-up ${p.velocity.y}`)
})

test('W and S reverse along the same line without looping or losing altitude',()=>{
  const m=fresh(new Vector3(0,0,-40))
  for(const z of [-1,1]){
    fly(m,.12,{z})
    assert.equal(m.phase,'Brake')
    assert.ok(m.velocity.z*z>0)
    fly(m,.88,{z})
    assert.ok(m.velocity.z*z< -10)
    assert.ok(Math.hypot(m.velocity.x,m.velocity.y)<1e-8)
  }
})

test('X sheds speed without losing altitude; release auto-brakes too', () => {
  const fast = fresh(new Vector3(0, 0, -40))
  const b = fly(fast, 0.6, {hover: true})
  assert.equal(fast.phase, 'Hover')
  assert.ok(Math.abs(b.y) < 1e-6, `altitude held: ${b.y}`)
  assert.ok(fast.velocity.length() < 10, `braked: ${fast.velocity.length()}`)
  assert.ok(fast.velocity.z < 0, 'brake never reverses')
  assert.ok(fast.thrust > 0)
  // Releasing W now applies the same powered brake instead of coasting.
  const coast = fresh(new Vector3(0, 0, -40))
  const c = fly(coast, 0.6, {})
  assert.equal(coast.phase, 'Brake')
  assert.ok(Math.abs(c.y) < 1e-6, `auto-brake altitude: ${c.y}`)
  assert.ok(coast.thrust > 0)
  assert.ok(Math.abs(coast.velocity.length() - fast.velocity.length()) < 1e-9)
  assert.ok(coast.energy > 0.99 && fast.energy < 0.99, 'auto-brake recharges; manual brake spends')
  fly(coast, 1.2, {})
  assert.equal(coast.phase, 'Hover')
  assert.ok(coast.velocity.length() < 0.3, `caught: ${coast.velocity.length()}`)
  const both = fresh(new Vector3(0, 0, -40))
  fly(both, 0.6, {hover: true, boost: true})
  assert.ok(Math.abs(both.velocity.length() - fast.velocity.length()) < 1e-9)
  assert.equal(both.heat, 0)
  // A fall under brake slows fast and never accelerates downward.
  const falling = fresh(new Vector3(0, -10, 0))
  fly(falling, 0.5, {hover: true})
  assert.equal(falling.phase, 'Hover')
  assert.ok(falling.velocity.y > -3.5 && falling.velocity.y > -10, String(falling.velocity.y))
})

test('boost heats up, cuts out at full heat, auto-hovers to recharge, then re-engages', () => {
  const settings = {...k,heatReset:50}
  const m = fresh(new Vector3(0, 0, -30))
  let hotAt = null, clearAt = null, energyAtHot = null, energyAtClear = null
  let speedAtHot = 0, speedAtClear = 0, maxHeat = 0, boostWhileHot = false
  let hoverThrustWhileHot = false, hoverWhileHot = false
  for (let i = 0; i < 450; ++i) {
    const cut = m.hot
    accelerate(m, 1 / 60, {boost: true}, settings)
    maxHeat = Math.max(maxHeat, m.heat)
    const t = (i + 1) / 60
    // Once the cutout is latched, a held boost must not burn or boost.
    if (cut && m.hot && (m.phase === 'Boost' || m.thrust === 1)) boostWhileHot = true
    if (cut && m.hot && m.phase === 'Hover') {
      hoverWhileHot = true
      if (m.thrust > 0) hoverThrustWhileHot = true
    }
    if (m.hot) {
      if (hotAt === null) { hotAt = t; energyAtHot = m.energy; speedAtHot = m.velocity.length() }
    } else if (hotAt !== null && clearAt === null) {
      clearAt = t; energyAtClear = m.energy; speedAtClear = m.velocity.length()
    } else if (clearAt !== null && t - clearAt >= .5) {
      break
    }
  }
  assert.ok(hotAt !== null && clearAt !== null, 'boost overheats and recovers')
  assert.ok(Math.abs(hotAt - 100 / k.heating) < 0.06, `hot at ${hotAt}`)
  assert.ok(Math.abs(clearAt - hotAt - 50 / k.cooling) < .03, `hot for ${clearAt - hotAt}s`)
  assert.ok(maxHeat > 0.999 && maxHeat <= 1, `max heat ${maxHeat}`)
  assert.equal(boostWhileHot, false, 'no boost thrust or Boost phase while overheated')
  assert.equal(hoverWhileHot, true, 'the cut-out suit auto-hovers while cooling')
  assert.equal(hoverThrustWhileHot, true, 'the hover stays powered')
  assert.ok(energyAtClear > energyAtHot + 0.3, 'battery recharges while the boost is cut out')
  assert.ok(speedAtClear < speedAtHot, 'the suit brakes while hot')
  // Held boost is burning again after the cutout clears.
  assert.equal(m.hot, false)
  assert.equal(m.phase, 'Boost')
  assert.ok(m.heat > 0.5 && m.heat < 0.8, String(m.heat))
  assert.ok(m.energy > 0 && m.energy < 1, String(m.energy))
  // Without boost, heat cools to zero and never goes negative.
  const cool = fresh(new Vector3(0, 0, -30))
  cool.heat = 0.1
  fly(cool, 1, {})
  assert.equal(cool.heat, 0)
  assert.equal(cool.hot, false)
})

test('burst spends charge and heat once, and is refused when it cannot run', () => {
  const dir = new Vector3(0, 0, -1)
  const m = fresh()
  accelerate(m, 1 / 60, {dash: dir}, k)
  assert.equal(m.fired, true)
  assert.equal(m.phase, 'Burst')
  assert.equal(m.thrust, 1)
  assert.ok(m.velocity.z < -15, 'burst adds impulse along its direction')
  assert.ok(m.velocity.y < 0 && m.velocity.y > -1, 'gravity acts during the burst coast')
  assert.ok(Math.abs(m.energy - (1 - 0.12)) < 0.005, `energy ${m.energy}`)
  assert.ok(Math.abs(m.heat - 0.14) < 0.01, `heat ${m.heat}`)
  // Refusals: no impulse, no charge spent, no heat added, no burst phase.
  // With power left, a refused tap leaves the suit in its powered hover.
  const cases = [
    ['low charge', {energy: 0.11}, {dash: dir}, 'Hover', true],
    ['hot latch', {heat: 0.5, hot: true}, {dash: dir}, 'Hover', true],
    ['empty', {energy: 0, empty: true}, {dash: dir}, 'Stall', false],
    ['hover', {}, {dash: dir, hover: true}, 'Hover', true]
  ]
  for (const [name, patch, input, phase, powered] of cases) {
    const s = Object.assign(fresh(), patch)
    const e0 = s.energy, h0 = s.heat
    accelerate(s, 1 / 60, input, k)
    assert.equal(s.fired, false, `${name}: fired`)
    assert.ok(Math.abs(s.velocity.z) < 0.05, `${name}: no impulse (${s.velocity.z})`)
    assert.ok(s.energy > e0 - 0.05, `${name}: no burst charge (${s.energy} from ${e0})`)
    assert.ok(s.heat <= h0 + 1e-9, `${name}: no burst heat (${s.heat} from ${h0})`)
    assert.equal(s.phase, phase, `${name}: phase`)
    assert.equal(s.thrust > 0, powered, `${name}: thrust ${s.thrust}`)
  }
  // A burst that fills the heat bar trips the cutout before boost can burn.
  const dash = fresh(new Vector3(0, 0, -30)); dash.heat = 0.9
  const control = fresh(new Vector3(0, 0, -30)); control.heat = 0.9
  accelerate(dash, 1 / 60, {dash: dir, boost: true}, k)
  accelerate(control, 1 / 60, {dash: dir}, k)
  assert.equal(control.hot, true, 'burst heat can trip the cutout by itself')
  assert.equal(dash.hot, true)
  assert.equal(dash.fired, true)
  assert.equal(dash.phase, 'Burst')
  assert.ok(Math.abs(dash.velocity.z - control.velocity.z) < 1e-9, 'no afterburner on the cutout frame')
  // A burst that spends the last of the charge leaves the suit empty.
  const last = fresh(); last.energy = 12 / k.capacity
  accelerate(last, 1 / 60, {dash: dir}, k)
  assert.equal(last.fired, true)
  assert.equal(last.empty, true)
  assert.ok(last.energy < 0.01, `energy ${last.energy}`)
})

test('a directional burst travels before the auto-brake catches it', () => {
  const m = fresh()
  accelerate(m, 1 / 60, {dash: new Vector3(0, 0, -1)}, k)
  let travelBeforeBrake = 0, brakeAt = null, speedAtBrake = 0, earlyBrake = false
  for (let i = 1; i <= 150; ++i) {
    accelerate(m, 1 / 60, {}, k)
    const step = Math.hypot(m.velocity.x, m.velocity.z) / 60
    if (brakeAt === null) {
      if (m.phase === 'Brake') {
        brakeAt = i / 60
        speedAtBrake = m.velocity.length()
      } else {
        travelBeforeBrake += step
        if (m.phase === 'Hover') earlyBrake = true
      }
    }
  }
  assert.equal(earlyBrake, false, 'the burst is not cut off immediately')
  assert.ok(brakeAt !== null && brakeAt > 0.3, `brake started at ${brakeAt}`)
  assert.ok(travelBeforeBrake > 5, `burst travelled ${travelBeforeBrake} m before braking`)
  assert.ok(speedAtBrake > 12, `still carrying speed when braking: ${speedAtBrake}`)
  assert.equal(m.phase, 'Hover')
  assert.ok(m.velocity.length() < 0.1, String(m.velocity.length()))
  assert.equal(m.energy, 1, 'the post-burst hover recharges')
  assert.equal(m.heat, 0)
  // Holding a control after the burst clears the grace; letting go brakes now.
  const held = fresh(new Vector3(0, 0, -40))
  accelerate(held, 1 / 60, {dash: new Vector3(0, 0, -1)}, k)
  fly(held, 0.2, {z: 1})
  assert.equal(held.phase, 'Cruise')
  accelerate(held, 1 / 60, {}, k)
  assert.equal(held.phase, 'Brake')
})

test('energy drains with thrust, auto-brake recharges, and X hover holds station', () => {
  // Boost burns 19 units per second; a one-second release recharges 14 and cools 21.
  const m = fresh(new Vector3(0, 0, -30))
  fly(m, 1, {boost: true})
  assert.ok(Math.abs(m.energy - 0.81) < 0.005, `boost energy ${m.energy}`)
  assert.ok(Math.abs(m.heat - 0.30) < 0.01, `boost heat ${m.heat}`)
  assert.equal(m.phase, 'Boost')
  assert.equal(m.thrust, 1)
  const before = m.velocity.length()
  fly(m, 1, {})
  assert.ok(Math.abs(m.energy - 0.95) < 0.005, `auto-brake energy ${m.energy}`)
  assert.ok(Math.abs(m.heat - 0.09) < 0.01, `auto-brake heat ${m.heat}`)
  assert.equal(m.phase, 'Brake')
  assert.ok(m.thrust > 0)
  assert.ok(m.velocity.length() < before && m.velocity.length() < 4, String(m.velocity.length()))
  fly(m, 0.5, {})
  assert.equal(m.phase, 'Hover')
  assert.ok(m.velocity.length() < 1.2, String(m.velocity.length()))
  assert.equal(m.energy, 1)
  assert.equal(m.heat, 0)
  // X hover works from spawn, drains 8 per second, and release recharges to full.
  const h = rest()
  const h0 = fly(h, 1, {hover: true})
  assert.equal(h.phase, 'Hover')
  assert.equal(h.active, true)
  assert.ok(Math.abs(h.energy - 0.92) < 0.005, `hover energy ${h.energy}`)
  assert.ok(h.thrust > 0)
  assert.ok(h.velocity.length() < 1e-9 && Math.abs(h0.y) < 1e-9)
  fly(h, 2, {})
  assert.equal(h.phase, 'Hover')
  assert.equal(h.energy, 1)
  assert.ok(h.velocity.length() < 1e-9)
})

test('auto-brake catches vertical motion under real gravity and recharges', () => {
  // Released climbing: gravity slows it through a real arc, then hover catches it.
  const up = fresh(new Vector3(0, 8, 0))
  let y = 0, maxY = 0, firstVy = 0
  for (let i = 0; i < 180; ++i) {
    accelerate(up, 1 / 60, {}, k)
    if (i === 0) firstVy = up.velocity.y
    y += up.velocity.y / 60
    maxY = Math.max(maxY, y)
  }
  assert.ok(firstVy > 0 && firstVy < 8, `gravity slows the climb: ${firstVy}`)
  assert.ok(maxY > 0.5, `it still rises before settling: ${maxY}`)
  assert.equal(up.phase, 'Hover')
  assert.ok(Math.abs(up.velocity.y) < 0.01 && up.velocity.length() < 0.02, String(up.velocity.length()))
  // Released while falling: jets catch it, but it still drops under gravity first.
  const down = fresh(new Vector3(0, -8, 0))
  let drop = 0, midY = 0, midVy = 0
  for (let i = 0; i < 180; ++i) {
    accelerate(down, 1 / 60, {}, k)
    drop += down.velocity.y / 60
    if (i === 9) { midY = drop; midVy = down.velocity.y }
  }
  assert.ok(midY < -0.5 && midVy < 0, `still falling while catching: ${midY} ${midVy}`)
  assert.equal(down.phase, 'Hover')
  assert.ok(Math.abs(down.velocity.y) < 0.01, String(down.velocity.y))
  assert.ok(drop < midY && drop > -2, `caught after a finite drop: ${drop}`)
  // The auto-brake recharges and cools immediately, not only once settled.
  const regen = fresh(new Vector3(0, 0, -40))
  regen.energy = 0.5; regen.heat = 0.5
  fly(regen, 1, {})
  assert.equal(regen.phase, 'Brake')
  assert.ok(regen.thrust > 0)
  assert.ok(Math.abs(regen.energy - 0.64) < 0.005, `energy ${regen.energy}`)
  assert.ok(Math.abs(regen.heat - 0.29) < 0.01, `heat ${regen.heat}`)
})

test('power loss and dives fall under real gravity with terminal drag and bounded speed', () => {
  // Empty: no thrust, no lift, no steering, no auto-hover, whatever is held.
  const empty = fresh(new Vector3(20, 0, 0), {energy: 0, empty: true})
  const drop = fly(empty, 0.5, {})
  assert.equal(empty.thrust, 0)
  assert.ok(drop.y < 0 && empty.velocity.y < -k.gravity * 0.4, `falling: ${empty.velocity.y}`)
  assert.ok(empty.velocity.x < 20, 'drag only; no lifted gravity or held altitude')
  assert.notEqual(empty.phase, 'Hover')
  const held = fresh(new Vector3(20, 0, 0), {energy: 0, empty: true})
  fly(held, 0.5, {z: 1, boost: true, hover: true, yaw: Math.PI / 2})
  assert.ok(held.velocity.distanceTo(empty.velocity) < 1e-9, 'controls do nothing without power')
  assert.equal(held.thrust, 0)
  // A dive pulls 2.15 g, and falls meet terminal drag well within the speed cap.
  const slow = fresh(new Vector3(), {energy: 0, empty: true})
  fly(slow, 0.2, {})
  const steep = fresh(new Vector3(), {energy: 0, empty: true})
  fly(steep, 0.2, {lift: -1})
  assert.equal(steep.phase, 'Dive')
  assert.equal(steep.thrust, 0)
  assert.ok(steep.velocity.y < slow.velocity.y * 1.8, `dive ${steep.velocity.y} vs ${slow.velocity.y}`)
  assert.ok(slow.velocity.y < -k.gravity * 0.18 && slow.velocity.y > -k.gravity * 0.25)
  const dive = fresh(new Vector3(0, 0, -24))
  fly(dive, 5, {lift: -1})
  assert.equal(dive.phase, 'Dive')
  assert.equal(dive.energy, 1)
  assert.ok(dive.velocity.length() < 105 && dive.velocity.length() > 50, String(dive.velocity.length()))
  const low = {...k, drag: 0.0001, capacity: 250}
  const fast = fresh(new Vector3(0, 0, -50))
  let peak = 0
  for (let i = 0; i < 480; ++i) {
    accelerate(fast, 1 / 60, {z: 1, boost: true}, low)
    peak = Math.max(peak, fast.velocity.length())
  }
  assert.ok(peak <= 114 + 1e-6 && peak > 100, `bounded boost speed ${peak}`)
  const wild = fresh(new Vector3(0, 0, -1000))
  accelerate(wild, 1 / 60, {z: 1}, low)
  assert.ok(wild.velocity.length() <= 114 + 1e-6, String(wild.velocity.length()))
  // Once the battery recharges past 18%, an idle suit auto-hovers again.
  const recover = fresh(new Vector3(0, -10, 0), {energy: 0, empty: true})
  fly(recover, 4, {})
  assert.equal(recover.phase, 'Hover')
  assert.ok(recover.thrust > 0 && recover.velocity.length() < 0.05, String(recover.velocity.length()))
  assert.ok(recover.energy > 0.18)
})

test('empty cuts power and waits for 18% recharge before thrust returns', () => {
  const m = fresh(new Vector3(0, 0, -5))
  m.energy = 0.03
  let firstEmpty = null, firstClear = null, clearEnergy = null
  let wasEmpty = false, bad = false, sawBoostAfter = false
  const input = {z: 1, boost: true}
  for (let i = 0; i < 180; ++i) {
    wasEmpty = m.empty
    accelerate(m, 1 / 60, input, k)
    const t = (i + 1) / 60
    if (m.empty) {
      if (firstEmpty === null) firstEmpty = t
      // A latched empty suit must not thrust while the controls stay held.
      if (wasEmpty && (m.thrust !== 0 || m.phase === 'Boost' || m.phase === 'Cruise')) bad = true
    }
    if (wasEmpty && !m.empty && firstClear === null) {
      firstClear = t
      clearEnergy = m.energy
    }
    assert.ok(m.energy >= 0 && m.energy <= 1, String(m.energy))
    assert.ok(m.heat >= 0 && m.heat <= 1, String(m.heat))
    if (firstClear !== null && m.phase === 'Boost') sawBoostAfter = true
  }
  assert.ok(firstEmpty !== null && firstEmpty < 0.2, `empty at ${firstEmpty}`)
  assert.ok(firstClear !== null && firstClear - firstEmpty > 1.0, `recharged after ${firstClear - firstEmpty}s`)
  assert.ok(clearEnergy > 0.17 && clearEnergy < 0.19, `cleared at ${clearEnergy}`)
  assert.equal(bad, false, 'no thrust while empty')
  assert.ok(sawBoostAfter, 'held boost burns again after the recharge')
  assert.ok(m.empty, 'a second burn cycle can run the battery down again')
})

test('powered states show thrust and station-keeping never lifts off a floor', () => {
  const cases = [
    [{}, 'Hover'],
    [{hover: true}, 'Hover'],
    [{z: 1}, 'Cruise'],
    [{x: 1}, 'Strafe'],
    [{z: -1}, 'Reverse']
  ]
  for (const [input, phase] of cases) {
    const m = rest({active: true})
    let y = 0, lifted = false
    for (let i = 0; i < 60; ++i) {
      accelerate(m, 1 / 60, input, k)
      if (m.velocity.y > 1e-9) lifted = true
      if (m.velocity.y < 0) m.velocity.y = 0 // a flat floor clamps downward motion
      y += m.velocity.y / 60
    }
    assert.equal(m.phase, phase, JSON.stringify(input))
    assert.ok(m.thrust > 0, `thrust ${m.thrust} for ${JSON.stringify(input)}`)
    assert.equal(lifted, false, `lifts off the floor for ${JSON.stringify(input)}`)
    assert.ok(Math.abs(y) < 1e-9, `altitude ${y} for ${JSON.stringify(input)}`)
  }
  // Climb, boost and burst are powered states too.
  const up = rest()
  accelerate(up, 1 / 60, {lift: 1}, k)
  assert.equal(up.phase, 'Climb')
  assert.ok(up.thrust > 0)
  const boost = fresh(new Vector3(0, 0, -30))
  accelerate(boost, 1 / 60, {boost: true}, k)
  assert.equal(boost.phase, 'Boost')
  assert.equal(boost.thrust, 1)
  const burst = fresh()
  accelerate(burst, 1 / 60, {dash: new Vector3(0, 0, -1)}, k)
  assert.equal(burst.phase, 'Burst')
  assert.equal(burst.thrust, 1)
})

test('under the same W thrust, descending gains speed and pulling up spends it', () => {
  function run(pitch) {
    const m = fresh(new Vector3(0, Math.sin(pitch), -Math.cos(pitch)).multiplyScalar(40))
    fly(m, .5, {z:1, pitch})
    return m.velocity.length()
  }
  const flat = run(0)
  assert.ok(run(-.6) > flat + 5)
  assert.ok(run(.6) < flat - 5)
})

test('drift cuts powered steering, then redirects with a speed cost', () => {
  for (const dt of [1/30, 1/60, 1/120]) {
    const m = fresh(new Vector3(0, 0, -60))
    const aim = {z:1, yaw:Math.PI/2}
    fly(m, .4, {...aim, drift:true, boost:true}, {dt})
    assert.equal(m.phase, 'Free fall')
    assert.equal(m.thrust, 0)
    assert.ok(m.velocity.y < -8 && m.velocity.z < -54)
    assert.equal(m.velocity.x, 0)
    const before = m.velocity.length()
    fly(m, .1, aim, {dt})
    assert.equal(m.phase, 'Redirect')
    assert.ok(heading(m.velocity) > .65 && heading(m.velocity) < 1.05)
    fly(m, .15, aim, {dt})
    assert.equal(m.phase, 'Cruise')
    assert.ok(m.velocity.x > 40 && m.velocity.x < before * .9)
    assert.ok(Math.abs(m.velocity.z) < .01)
  }
})

test('cutting thrust at rest drops straight down and release catches the fall',()=>{
  const m=rest()
  fly(m,1,{drift:true})
  assert.ok(m.active && m.drifting && m.velocity.y < -22)
  assert.equal(m.thrust,0)
  fly(m,2,{yaw:1})
  assert.equal(m.phase,'Hover')
  assert.equal(m.velocity.x,0)
  assert.equal(m.velocity.z,0)
})

test('cutoff overrides steering, reverse, hover and boost even below cruising speed',()=>{
  const m=fresh(new Vector3(),{energy:.5})
  fly(m,.25,{drift:true,x:1,z:-1,lift:1,hover:true,boost:true,dash:new Vector3(1,0,0)})
  assert.equal(m.thrust,0)
  assert.ok(m.energy>.5 && !m.fired && m.velocity.y < -5)
  assert.equal(m.velocity.x,0)
  assert.equal(m.velocity.z,0)
})

test('slow flight enters free fall and hover cancels the exit turn', () => {
  const m = fresh(new Vector3(0, 0, -5))
  fly(m, .1, {drift:true})
  assert.equal(m.drifting, true)
  m.velocity.z = -50
  fly(m, .2, {drift:true, yaw:1})
  assert.equal(m.drifting, true)
  fly(m, .2, {hover:true, yaw:1})
  assert.equal(m.phase, 'Hover')
  assert.equal(m.redirect, 0)
  assert.equal(m.velocity.x, 0)
})

test('difficulty gates both the initial burst and sustained boost costs',()=>{
  for(const [name,preset] of Object.entries(levels)){
    const m=fresh()
    const settings={...momentumDefaults,...preset}
    accelerate(m,1/60,{dash:new Vector3(0,0,-1)},settings)
    assert.equal(m.heat>0,name!=='Easy')
    assert.equal(m.energy<1,name==='Hard')
    fly(m,3.5,{z:1,boost:true},{settings})
    assert.equal(m.hot,name!=='Easy')
    assert.equal(m.energy<1,name==='Hard')
    if(name==='Easy') assert.equal(m.phase,'Boost')
    fly(m,4,{},{settings})
    assert.equal(m.hot,false)
  }
})

test('boost display matches burst admission and distinguishes low charge from lockout',()=>{
  const dash=new Vector3(0,0,-1)
  for(const [patch,input,status] of [
    [{hot:true,heat:.6},{},'Cooling'],
    [{empty:true,energy:.15},{},'Charging'],
    [{energy:.1},{},'Hold only'],
    [{},{drift:true},'Cut off'],
    [{},{hover:true},'Hover lock'],
    [{energy:.12},{},'Ready']
  ]){
    const m=fresh(new Vector3(),patch)
    assert.equal(boostStatus(m,input,k),status)
    accelerate(m,1/60,{...input,dash},k)
    assert.equal(m.fired,status==='Ready')
  }
  const m=fresh(new Vector3(),{energy:.1})
  accelerate(m,1/60,{boost:true},k)
  assert.equal(m.phase,'Boost')
  assert.equal(burstPercent({...k,capacity:40}),30)
})

test('thrust cutoff cools twice as fast and releases a heat lock sooner',()=>{
  const powered=fresh(new Vector3(),{hot:true,heat:1})
  const falling=fresh(new Vector3(),{hot:true,heat:1})
  assert.equal(k.heatReset,80)
  fly(powered,.7,{z:1})
  fly(falling,.7,{drift:true})
  assert.ok(Math.abs((1-falling.heat)-2*(1-powered.heat))<1e-6)
  assert.ok(powered.hot&&!falling.hot)
})
