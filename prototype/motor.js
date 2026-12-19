import {accelerate, momentumDefaults, ready} from './momentum.js'
import {Vector3} from 'three'
import {geometry} from '../src/game/motion/geometry.js'
import {body} from '../src/game/motion/body.js'
import {start} from '../src/game/routes/course.js'

// Both cruise and burst pass through the city's swept body collision.
//
// Frame: yaw 0 faces world -Z and positive yaw turns toward +X. Positive
// pitch looks up. Input x is right, z is forward (along the view, pitch
// included), lift is +1 up / -1 down.

export const defaults = {speed:20, boostSpeed:52, climb:14, accel:4, brake:3, surgeDecay:3.2}

// Upright collision cylinder, as upstream's body: foot to head.
const R = .35, H = 1.69
const HIP = .9          // hip centre above the foot
const HOVER = 1.5       // spawn clearance above the roof
// The separation gap must be smaller than a frame of thrust even at 360 Hz.
const SKIN = .00001, CAMERA = .25, MAX_DT = .1, STREET = -19.2

// A contact face on a shape: its side, roof/underside, or the whole of a round shape.
function faceKey(s, nx, ny, nz) {
  let face
  if (s.r) face = 'r'
  else if (ny > 1e-6) face = 'top'
  else if (ny < -1e-6) face = 'bottom'
  else if (Math.abs(nx) >= Math.abs(nz)) face = nx > 0 ? '+x' : '-x'
  else face = nz > 0 ? '+z' : '-z'
  return s.id + face
}

// ctx is the makeStage context after city(ctx) has registered its shapes.
export function flightMotor(ctx) {
  const geo = geometry(ctx, new Vector3(start.x, start.y, start.z))
  const feet = body(geo,ctx.waterAt)
  const position = new Vector3(), velocity = new Vector3()
  const foot = new Vector3(), to = new Vector3(), from = new Vector3()
  const target = new Vector3(), forward = new Vector3(), right = new Vector3()
  const normal = new Vector3(), surface = new Vector3(), near = []
  // A burst: extra velocity on top of the eased one, fading at surgeDecay per second.
  const surge = new Vector3(), travel = new Vector3()
  let time = 0, sliding = false
  // Faces touched last step and this step. A face only reports an impact on
  // entry, so holding into it stays quiet; old faces drop out when released.
  let previous = new Set(), current = new Set()
  let best = null, pressed = false

  const motor = {geo, position, velocity, surge, travel, grounded:false, thrust: 0, yaw: 0, blocked: false, impact: null, step, reset, camera, burst, reach}

  // Record a contact at the body centre; horizontal faces report the surface itself.
  function contact(s, nx, ny, nz, cx, cy, cz, speed) {
    const key = s ? faceKey(s, nx, ny, nz) : 'street'
    current.add(key)
    if (ny <= 1e-6) pressed = true
    if (previous.has(key) || !(speed > 1e-9)) return
    if (best && best.speed >= speed) return
    let px = cx, py = cy, pz = cz
    if (Math.abs(ny) <= 1e-9) { px -= nx * R; pz -= nz * R; py += HIP }
    else if (ny < 0) py += H
    best = {px, py, pz, nx, ny, nz, speed}
  }

  let leavingRoof
  function spawn() {
    foot.set(start.x, start.y, start.z)
    // Same recovery as the game: a start buried in roof caps lifts to the highest surface.
    if (!feet.clear(foot.x, foot.y, foot.z)) foot.y = feet.below(foot.x, 1e4, foot.z)?.y ?? foot.y
    foot.y = (feet.below(foot.x, foot.y + .055, foot.z, .11)?.y ?? foot.y) + HOVER
    feet.separate(foot)
    position.copy(foot).y += HIP
  }

  function reset() {
    Object.assign(motor,ready)
    time = 0
    sliding = false
    spawn()
    leavingRoof = true
    velocity.set(0, 0, 0)
    surge.set(0, 0, 0)
    travel.set(0,0,0)
    motor.grounded = false
    motor.yaw = 0
    motor.thrust = 0
    motor.blocked = false
    motor.impact = null
    previous.clear()
    current.clear()
    best = null
    pressed = false
    geo.update(0, position)
  }

  // Slide the foot along whatever the sweep meets first, up to four times.
  function move(dt) {
    sliding = false
    let remaining = dt
    for (let i = 0; i < 4 && remaining > 1e-7; ++i) {
      travel.copy(velocity).add(surge)
      to.copy(foot).addScaledVector(travel, remaining)
      const shapes = geo.query(Math.min(foot.x, to.x) - R, Math.min(foot.z, to.z) - R,
        Math.max(foot.x, to.x) + R, Math.max(foot.z, to.z) + R, near,
        Math.min(foot.y, to.y), Math.max(foot.y, to.y) + H, remaining)
      let first = null, firstShape = null
      for (const s of shapes) {
        if (s.player === false) continue
        from.copy(foot)
        if (s.dynamic) from.addScaledVector(normal.set(s.vx, s.vy, s.vz), remaining)
        const hit = geo.sweep(s, from, to, R, H)
        if (hit && (!first || hit.t < first.t)) { first = hit; firstShape = s }
      }
      if (!first) return foot.copy(to)
      sliding = true
      const {t, nx, ny, nz} = first
      const cx = foot.x + (to.x - foot.x) * t, cy = foot.y + (to.y - foot.y) * t, cz = foot.z + (to.z - foot.z) * t
      const inward = -((travel.x - firstShape.vx) * nx + (travel.y - firstShape.vy) * ny + (travel.z - firstShape.vz) * nz)
      contact(firstShape, nx, ny, nz, cx, cy, cz, inward)
      foot.lerp(to, t).addScaledVector(normal.set(nx, ny, nz), SKIN)
      remaining *= 1 - t
      for (const v of [velocity, surge]) {
        const into = v.dot(normal)
        if (into < 0) v.addScaledVector(normal, -into)
      }
    }
  }

  // input {x,z,lift,boost,yaw,pitch}, settings {speed,boostSpeed,climb,accel,brake}.
  function step(dt, input = {}, settings = {}) {
    const k = input.momentum ? {...defaults,...momentumDefaults,...settings} : {...defaults,...settings}
    motor.impact = null
    best = null
    pressed = false
    dt = Math.min(MAX_DT, Math.max(0, dt))
    if (!dt) return
    time += dt
    const yaw = input.yaw ?? 0, pitch = Math.max(-1.5, Math.min(1.5, input.pitch ?? 0))
    const lift = Math.max(-1, Math.min(1, input.lift ?? 0))
    motor.yaw = yaw

    if(input.momentum) {
      if(input.damage){
        const power=input.damage>=1?(k.limp??42)/100:1-.32*input.damage
        for(const name of ['drive','pickup','afterburner','impulse','turnForce']) k[name]*=power
        k.jets-=Math.max(0,k.jets-k.gravity)*(1-power)
      }
      if(input.spinning) k.turnLoss*=1-(k.spinSave??70)/100
      // Faster launches reach full lift before the edge of the starting roof.
      // Keep downward aim from driving the boots into it. C overrides this.
      if(leavingRoof && (lift<0 || !feet.below(position.x,position.y-HIP+.01,position.z,HOVER+.05))) leavingRoof=false
      accelerate(motor,dt,{...input,yaw,pitch:leavingRoof?(input.z<0?Math.min(0,pitch):Math.max(0,pitch)):pitch,lift},k)
    } else classic(dt,input,k,yaw,pitch,lift)

    geo.update(time, position, dt)
    foot.copy(position).y -= HIP
    move(dt)
    const low = foot.y
    feet.separate(foot)
    // Separation lifts the body onto a roof or the street: a downward push has nowhere to go.
    if (foot.y > low + 1e-6) {
      const support = feet.below(foot.x, foot.y + .01, foot.z, .05)
      const tx = velocity.x + surge.x, ty = velocity.y + surge.y, tz = velocity.z + surge.z
      if (support?.s) {
        const grade = geo.grade(support.s, foot.x, surface)
        if (grade) surface.set(-grade.x, 1, -grade.z).normalize()
        else surface.set(0, 1, 0)
        const speed = -(tx * surface.x + ty * surface.y + tz * surface.z)
        contact(support.s, surface.x, surface.y, surface.z, foot.x, support.y, foot.z, speed)
      } else if (Math.abs(foot.y - STREET) < 1e-4) contact(null, 0, 1, 0, foot.x, STREET, foot.z, -ty)
    }
    // Skim the river at boot clearance. A roof or deck above it still wins.
    const water = ctx.waterAt?.(foot.x,foot.z)
    if (water) foot.y = Math.max(foot.y, -22.2 + .42)
    if (foot.y > low + 1e-6) {
      velocity.y = Math.max(0, velocity.y)
      surge.y = Math.max(0, surge.y)
    }
    motor.grounded = !!feet.below(foot.x,foot.y+.01,foot.z,.035)
    position.copy(foot).y += HIP
    travel.copy(velocity).add(surge)
    if(!input.momentum) motor.thrust = Math.min(1, .18 + .82 * travel.length() / k.boostSpeed)
    motor.impact = best && {point: new Vector3(best.px, best.py, best.pz), normal: new Vector3(best.nx, best.ny, best.nz).normalize(), speed: best.speed}
    motor.blocked = pressed
    const stale = previous
    previous = current
    current = stale
    current.clear()
  }

  function classic(dt,input,k,yaw,pitch,lift) {
    // Analog stick keeps its magnitude, a diagonal key pair is normalised.
    let x = input.x ?? 0, z = input.z ?? 0
    let power = Math.hypot(x, z)
    if (power > 1) { x /= power; z /= power }
    // Boost alone flies forward; with a direction it flies that way at full power.
    if (input.boost && !input.ascent) {
      if (power < 1e-3) { x = 0; z = 1 } else { x /= power; z /= power }
    }
    const cp = input.ascent ? 1 : Math.cos(pitch)
    forward.set(Math.sin(yaw) * cp, input.ascent ? 0 : Math.sin(pitch), -Math.cos(yaw) * cp)
    right.set(Math.cos(yaw), 0, Math.sin(yaw))
    target.set(0, 0, 0).addScaledVector(right, x).addScaledVector(forward, z)
      .multiplyScalar(input.boost ? k.boostSpeed : k.speed)
    if (input.ascent) {
      // Deflect the thrust vector without gaining speed on a diagonal.
      target.multiplyScalar(k.vectoring ?? .58)
      target.y = k.boostSpeed
      target.setLength(k.boostSpeed)
    } else target.y += lift * k.climb

    // Ease toward the wish velocity: faster when steering, slower to hover on release.
    const steering = Math.abs(x) + Math.abs(z) > 1e-3 || lift !== 0
    // Redirect momentum through a bank without losing speed to vector averaging.
    const response = 1 - Math.exp(-(steering ? k.accel : k.brake) * dt)
    const speed = velocity.length()
    if (input.boost && !sliding && speed > 1 && target.lengthSq() > 1) {
      const angle = velocity.angleTo(target)
      const axis = right.crossVectors(velocity, target)
      if (axis.lengthSq() < 1e-9) axis.set(0, 1, 0)
      velocity.applyAxisAngle(axis.normalize(), angle * response)
      velocity.setLength(speed + (target.length() - speed) * response)
    } else velocity.lerp(target, response)

    surge.multiplyScalar(Math.exp(-k.surgeDecay * dt))
    if (surge.lengthSq() < 1e-4) surge.set(0, 0, 0)
  }

  // A burst in a world direction (normalised here), at speed m/s.
  function burst(direction, speed) {
    surge.addScaledVector(normal.copy(direction).normalize(), speed)
  }

  // Distance along a unit direction to the first building, up to range.
  function reach(origin, direction, range) {
    return geo.cast(origin, to.copy(origin).addScaledVector(direction, range), .05)
  }

  // Pull a follow camera in from desired toward target until it clears the buildings.
  function camera(origin, desired) {
    const out = new Vector3().copy(desired).sub(origin)
    const length = out.length()
    if (length < 1e-6) return desired.clone()
    const reach = geo.cast(origin, desired, CAMERA)
    return out.multiplyScalar(Math.min(1, reach / length)).add(origin)
  }

  reset()
  return motor
}
