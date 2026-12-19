import { Euler, MathUtils, Quaternion } from 'three'
import { V, X, Y, Z, PI, sin, min, max, smooth, sat, mix } from '../src/player/atelier.js'
import { packJet } from './pack.js'
import { poseHold } from '../src/player/cadence.js'
import { createFlightRig, turn } from './flight-rig.js'

const rad = MathUtils.degToRad
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const damp = (a, b, k, dt) => dt > 0 ? mix(a, b, 1 - Math.exp(-k * dt)) : a
const localEuler = (x, y, z) => new Quaternion().setFromEuler(new Euler(rad(x), rad(y), rad(z), 'XYZ'))

// Flight pose: one fitted-skeleton solver, upstream coast/freeFlight layers,
// and an anatomical base pose driven by the motor's continuous state.
// Side +1 is the pilot's left arm or leg; local +Z faces forward, +X left.
export function animator(rig, settings) {
  const { root, table, limbs, spine, head } = rig
  const solver = createFlightRig(rig)
  const backJet = packJet(table)
  const suitFrame = new Quaternion(), exhaust = V()
  const hold = poseHold(table.bones)
  const blend = { Study: 1, Hover: 0, Boost: 0, Dive: 0, Land: 0, Ascent: 0 }
  const S = settings
  const restHip = solver.hipRest

  let elapsed = 0
  const air = { touchdown: Infinity }
  const vTmp = V(0, 0, 0)
  // Upstream freeFlight/coast call arm poses that can sit on the far side of
  // the fitted pose (for example an overhead reach over a tucked, swept-back
  // Boost shoulder). Blending local quaternions through ~180 degrees crosses
  // the shortest-path boundary and flips the arm. Ease the upstream arm layer
  // out continuously as its local joint distance grows: full upstream arms
  // within 96 degrees, fading to the fitted base arms by 144 degrees. Spine,
  // pelvis and legs always keep the upstream layer.
  const armChains = { l: [], r: [] }
  for (const bone of table.bones) {
    if (!/^(shoulder|upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/.test(bone.name)) continue
    if (bone.name.endsWith('_l')) armChains.l.push(bone)
    else if (bone.name.endsWith('_r')) armChains.r.push(bone)
  }
  const safeArmLow = rad(96), safeArmHigh = rad(144)
  const armTarget = new Quaternion()
  function guardedOverlay(weight, draw, layerArms = true) {
    const base = { l: armChains.l.map(b => b.quaternion.clone()), r: armChains.r.map(b => b.quaternion.clone()) }
    solver.overlay(weight, () => {
      draw()
      for (const side of ['l', 'r']) {
        const chain = armChains[side], rest = base[side]
        if (!layerArms) {
          for (let i = 0; i < chain.length; i++) chain[i].quaternion.copy(rest[i])
          continue
        }
        let worst = 0
        for (let i = 0; i < chain.length; i++) worst = Math.max(worst, chain[i].quaternion.angleTo(rest[i]))
        const keep = smooth(safeArmHigh, safeArmLow, worst)
        if (keep >= 1 - 1e-6) continue
        for (let i = 0; i < chain.length; i++) {
          if (keep <= 1e-6) { chain[i].quaternion.copy(rest[i]); continue }
          armTarget.copy(chain[i].quaternion)
          chain[i].quaternion.copy(rest[i]).slerp(armTarget, keep)
        }
      }
    })
  }
  const state = {
    init: false,
    chestTurn: 0, armTurn: 0, hipTurn: 0, kneeTurn: 0,
    chestBank: 0, hipBank: 0,
    wristFlex: [0, 0], twistLag: [0, 0],
    lookFastYaw: 0, lookSlowYaw: 0, lookHipYaw: 0, lookFastPitch: 0, lookSlowPitch: 0,
    pitchPose: 0, pitchGaze: 0, stopPose: 0,
    burstActive: false, burstAge: Infinity, burstVertical: false, verticalMemory: 0,
    liveTuck: 0, preTuck: 0, burstTuck: 0,
    burstCount: -1, burstFoot: -1, burstLead: 1, burstStyle: 0, burstVariation: .5
  }

  // The viewer's Study stance and the Land catch are kept as exact layers over
  // the new base pose: at weight 1 they reproduce the original prototype's
  // raised-palm stance and planted landing, and they still ease out smoothly
  // when the viewer or the motor changes mode.
  function drawLegacy(W, F) {
    const { r, h, b, d, l, climb } = W
    const { load, stop, drift, rise, steer, spool, brace, pulse, bank, crouch, flight } = F
    const xform = solver.bone
    xform('hip').quaternion.identity()
    xform('spine_01').quaternion.identity()
    solver.spineBone.quaternion.copy(localEuler(
      4 * h - 7 * rise + 27 * crouch + 18 * load + 12 * spool - 9 * stop + 24 * brace,
      19 * load - 16 * drift - 12 * steer + 31 * brace - 17 * crouch * (flight ? 1 : 0),
      .18 * bank * rise))
    xform('spine_03').quaternion.identity()
    xform('neck').quaternion.identity()
    // Object3D.rotation order is XYZ, so build the same local quaternion.
    let headX = -32 * climb + 7 * r - 7 * h - 53 * b - 22 * d - 20 * crouch + 2 * pulse
    if (flight) headX = -clamp(flight.pitch * .76, -24, 65) - 12 * load + 17 * brace - 15 * crouch - 32 * rise
    solver.headBone.quaternion.copy(localEuler(headX, 20 * r - 14 * steer, 0))
    solver.pelvis.rest()
    for (const limb of limbs) {
      const { s, arm, elbow, hand, hip, knee, boot, rest, fingers, thumb, normal } = limb
      const lead = s > 0
      xform('shoulder' + sideSuffix(s)).quaternion.identity()
      xform('ball' + sideSuffix(s)).quaternion.identity()
      const spread = h * ((S.spread ?? 27) + 2 * pulse) - climb * ((S.spread ?? 27) - 14) + b * 14 + d * 19 + l * 12 + crouch * 23
      const swing = lead ? 1 : -1
      const outside = Math.max(0, steer * s)
      const inside = Math.max(0, -steer * s)
      const open = spread + outside * (S.reach ?? 51) + rise * (14 - 16 * inside) + spool * 16 + (24 + s * 15) * brace + 45 * stop + 24 * load + drift * s * 23
      const upper = turn(Z, s * open).multiply(turn(X, 13 * h + 9 * b + 10 * d - 14 * outside - 10 * rise - 35 * crouch - brace * (26 + s * 11) + load * (24 + 27 * swing) - 25 * stop + drift * s * 42))
      upper.slerp(turn(Z, lead ? 24 : -31).multiply(turn(X, lead ? 7 : -3)), r)
      upper.multiply(turn(Y, (lead ? -20 : -32) * r))
      const flex = brace * (57 + s * 8) + 55 * Math.abs(drift) + load * (46 - 16 * swing) + stop * 29 + 21 * h + rise * (13 + 37 * inside - 30 * outside) + b * (21 - 15 * outside) + 12 * d + 25 * crouch + (lead ? 29 : 114) * r
      const lower = upper.clone().multiply(turn(X, -flex))
      const studyHand = lead ? turn(Z, -7).multiply(turn(X, 68)).multiply(turn(Z, -50)) : turn(Z, -5).multiply(turn(X, -82))
      const handFrame = turn(Z, s * (spread * .29 + outside * 42)).multiply(turn(X, 8 * h + 7 * b + 10 * d - 8 * rise + 37 * l)).slerp(studyHand, r)
      const axis = V(0, -1, 0).applyQuaternion(lower)
      const fingersOut = Z.clone().applyQuaternion(handFrame)
      const bend = fingersOut.angleTo(axis)
      if (bend > rad(48)) handFrame.premultiply(new Quaternion().setFromUnitVectors(fingersOut, axis).slerp(new Quaternion(), rad(48) / bend))
      const palm = handFrame.multiply(rest.hand)
      const fore = lower.multiply(rest.elbow)
      const delta = palm.clone().multiply(fore.clone().invert())
      const along = axis.dot(delta)
      const twist = new Quaternion(axis.x * along, axis.y * along, axis.z * along, delta.w).normalize()
      fore.premultiply(new Quaternion().slerp(twist, .54))
      arm.quaternion.copy(upper).multiply(rest.arm)
      elbow.quaternion.copy(arm.quaternion).invert().multiply(fore)
      hand.quaternion.copy(fore).invert().multiply(palm)
      const grip = .45 * brace + r * (lead ? .2 : .055) + .035 * h + .12 * b + .21 * d + .42 * l
      for (const { bone, axis: curlAxis, angle } of fingers) bone.quaternion.setFromAxisAngle(curlAxis, angle * grip)
      thumb.quaternion.premultiply(turn(normal, s * r * (lead ? 23 : 15)))
      const tuck = flight ? brace * (lead ? 57 : 10) + load * (lead ? S.knee ?? 74 : -14) + stop * (lead ? 43 : 16) + Math.max(0, drift * s) * 65 : 0
      const hover = flight ? (lead ? -10 : -3) : (lead ? -34 : -4)
      const stance = 5 * h + 3 * b + 4 * d - 4.4 * rise + 4 * outside + 9 * l + brace * 14 + stop * 9 + load * 13
      const lift = h * hover * (1 - rise) + b * (lead ? -6 : 1) - spool * 38 - outside * 13 + d * 2 - crouch * 61 - tuck
      const thigh = turn(Z, -bank * rise * (S.hipLag ?? .56) + s * stance).multiply(turn(X, lift))
      const bent = flight ? (lead ? 18 : 9) : (lead ? 57 : 19)
      const kneeAngle = (flight ? 0 : blend.Hover * bent) + climb * (lead ? 18 : 9) - rise * (lead ? 15 : 6)
        + Math.max(0, tuck) * 1.17 + load * 21 + b * (lead ? 13 : 6) + spool * 63 + outside * 17 + d * 4 + crouch * 104
      const shin = thigh.clone().multiply(turn(X, kneeAngle))
      thigh.slerp(turn(Z, lead ? 6 : -8).multiply(turn(X, lead ? -7 : 2)), r)
      shin.slerp(turn(Z, lead ? 11 : -7).multiply(turn(X, lead ? -1 : 7)), r)
      hip.quaternion.copy(thigh).multiply(rest.hip)
      knee.quaternion.copy(hip.quaternion).invert().multiply(shin).multiply(rest.knee)
      boot.quaternion.copy(shin.multiply(rest.knee)).invert().multiply(turn(X, 6 * h + 9 * b + 18 * d)).multiply(turn(Y, r * (lead ? 15 : -39)))
    }
  }

  return (mode, t, dt, restart, flight) => {
    const response = S.response ?? 6
    hold.restore()
    // The standalone viewer only needs a fresh landing clock when Land itself
    // is selected; keeping elapsed through an exit lets the landing crouch fade
    // with its blend weight instead of popping back to deep compression.
    if (restart && (flight || mode === 'Land')) elapsed = 0
    elapsed += dt
    const inFlight = !!flight
    for (const name in blend) blend[name] = flight && restart ? Number(mode === name) : MathUtils.damp(blend[name], Number(mode === name), response, dt)

    const { Study: r, Boost: b, Dive: d, Land: l, Ascent: climb } = blend
    const h = blend.Hover + climb
    const loadIn = sat(flight?.windup ?? 0)
    const vertIn = sat(flight?.verticalLoad ?? 0)
    const load = loadIn - vertIn
    const stop = sat(flight?.brake ?? 0)
    const drift = clamp(flight?.lateral ?? 0, -1, 1)
    const rise = sat(flight?.rise ?? climb)
    const steer = clamp(flight?.steer ?? (S.steer ?? .88) * Math.sin(t * 1.85) * climb, -1, 1)
    const spool = vertIn
    const brace = Math.min(1, Math.max(flight?.brace ?? 0, .45 * (flight?.prepare ?? 0)))
    const crouch = flight ? l * (.12 + .88 * (flight.compression ?? 0))
      : l * (1 - .72 * MathUtils.smoothstep(elapsed, .46, 1.35))
    const bank = clamp(flight?.bank ?? 25 * steer, -90, 90)
    const bankEff = clamp(bank + (flight ? drift * (S.lean ?? 56) : 0), -88, 88)
    const pitch = b * (S.boost ?? 78) + d * (S.dive ?? 145)
    const pitchDeg = flight ? (flight.pitch ?? 0) : pitch
    const art = clamp(flight?.articulation ?? S.articulation ?? 1, 0, 1.5)
    const artSafe = sat(art)
    const steerAmp = .55 + .45 * artSafe
    // Airspeed may arrive in m/s (flight motor) or as normalized 0..1 pace.
    const rawSpeed = flight && Number.isFinite(flight.speed) ? Math.max(0, flight.speed) : 0
    let speed, rush
    if (flight) {
      if (rawSpeed > 1) { speed = rawSpeed; rush = smooth(5, 45, rawSpeed) }
      else { speed = rawSpeed * 52; rush = smooth(5, 45, speed) }
    } else {
      speed = Math.max(0, 45 * (.75 * b + .9 * d) + 9 * climb)
      rush = clamp(b * .6 + d * .75 + climb * .1, 0, 1)
    }
    const lookYaw = clamp(flight?.lookYaw ?? 0, -85, 85)
    const lookPitch = clamp(flight?.lookPitch ?? 0, -65, 65)
    const pulse = Math.sin(t * 2.15)
    const step = 2.15

    // Gaze and turn lead. The head/neck follow look and turn on the fastest
    // clock; chest, arm reach, hips and knees trail on staggered damped clocks.
    const turnCmd = clamp(.7 * steer + .45 * clamp(bank / Math.max(20, S.bank ?? 46), -1, 1) + .28 * drift, -1.25, 1.25)
    // The motor already shapes windup/verticalLoad as eased ramps. Ease the
    // combined tuck load on top (fast attack, softer release) so a canceled or
    // non-firing Shift cannot snap the knees back in one frame.
    const preNow = max(loadIn, vertIn)
    const justReset = !state.init || (inFlight && restart)
    if (justReset) {
      state.init = true
      state.chestTurn = state.armTurn = state.hipTurn = state.kneeTurn = turnCmd
      state.chestBank = state.hipBank = bankEff
      state.lookFastYaw = state.lookSlowYaw = state.lookHipYaw = lookYaw
      state.lookFastPitch = state.lookSlowPitch = lookPitch
      state.pitchPose = state.pitchGaze = pitchDeg
      state.stopPose = stop
      state.liveTuck = preNow
      state.burstActive = false
      state.burstAge = Infinity
      state.verticalMemory = 0
      state.preTuck = 0
      state.burstTuck = 0
      state.burstCount = -1
    }
    // Detect a new launch from burstAge resetting; the overlay style/side is
    // latched once per burst so nothing changes mid-recovery.
    const prevVert = state.verticalMemory
    const burstRaw = flight?.burstAge
    const burstAge = Number.isFinite(burstRaw) ? Math.max(0, burstRaw) : Infinity
    const isBurst = Number.isFinite(burstAge)
    if (isBurst && (!state.burstActive || burstAge < state.burstAge - .05)) {
      const idx = ++state.burstCount
      const turned = Math.abs(steer + drift * .5) > .22 ? Math.sign(steer + drift * .5) : 0
      state.burstFoot = turned ? -turned : (idx % 2 ? 1 : -1)
      state.burstLead = -state.burstFoot
      state.burstStyle = turned ? (turned > 0 ? 1 : 3) : [0, 4, 1, 2, 3][idx % 5]
      state.burstVariation = .28 + .44 * (.5 + .5 * Math.sin(idx * 2.399 + .7))
      state.burstVertical = prevVert > .25 || vertIn > .25 || rise > .45
      state.burstTuck = max(state.preTuck, preNow)
      state.burstActive = true
    }
    if (!isBurst) state.burstActive = false
    state.burstAge = burstAge
    state.verticalMemory = vertIn
    state.preTuck = preNow
    state.liveTuck = justReset ? preNow : damp(state.liveTuck, preNow, preNow > state.liveTuck ? response * 3 : response * .65, dt)

    state.chestTurn = damp(state.chestTurn, turnCmd, response * 1.18, dt)
    state.armTurn = damp(state.armTurn, turnCmd, response * .95, dt)
    state.hipTurn = damp(state.hipTurn, turnCmd, response * .55, dt)
    state.kneeTurn = damp(state.kneeTurn, turnCmd, response * .78, dt)
    state.chestBank = damp(state.chestBank, bankEff, response * 1.1, dt)
    state.hipBank = damp(state.hipBank, bankEff, response * .55, dt)
    // Gaze leads on the fastest clock, chest follows, hips counter last.
    state.lookFastYaw = damp(state.lookFastYaw, lookYaw, response * 2.2, dt)
    state.lookSlowYaw = damp(state.lookSlowYaw, lookYaw, response * .9, dt)
    state.lookHipYaw = damp(state.lookHipYaw, lookYaw, response * .45, dt)
    state.lookFastPitch = damp(state.lookFastPitch, lookPitch, response * 2.2, dt)
    state.lookSlowPitch = damp(state.lookSlowPitch, lookPitch, response * .8, dt)
    // The root follows the motor's pitch immediately; torso/limb posture and
    // gaze ease after it. This overlap keeps launch/brake transitions from
    // snapping the neck, arms or knees, and lets the head catch the horizon.
    state.pitchPose = damp(state.pitchPose, pitchDeg, response * .85, dt)
    state.pitchGaze = damp(state.pitchGaze, pitchDeg, response * 1.5, dt)
    state.stopPose = damp(state.stopPose, stop, response * .42, dt)
    const flare = state.stopPose

    // Continuous posture weights. In flight the actual flight-path pitch drives
    // the hover -> boost -> dive blends, so switching the spectator base mode
    // at prone .38 never pops a joint. In the standalone viewer the mode blend
    // weights do the same job.
    const pProne = inFlight ? smooth(16, 74, state.pitchPose) : 0
    const pDive = inFlight ? smooth(96, 128, state.pitchPose) : 0
    let wHover, wBoost, wDive
    if (inFlight) {
      wHover = 1 - pProne
      wDive = pDive
      wBoost = max(0, 1 - wHover - wDive)
    } else {
      const total = h + b + d
      if (total > 1e-4) { wHover = h / total; wBoost = b / total; wDive = d / total }
      else { wHover = 1; wBoost = 0; wDive = 0 }
    }
    const pick = (hv, bo, di) => hv * wHover + bo * wBoost + di * wDive

    // Shift loads: windup and verticalLoad both drive a compact tuck every
    // time they play; burstAge's first third of a second adds the launch kick,
    // then relaxes into a swept extension and a trailing-side recovery.
    const yank = isBurst ? sin(PI * sat(burstAge / .36)) * (1 - smooth(.14, .42, burstAge)) : 0
    const extend = isBurst ? smooth(.08, .38, burstAge) * (1 - smooth(.66, 1.05, burstAge)) : 0
    const recover = isBurst && burstAge > .26 && burstAge < .95 ? sin(PI * sat((burstAge - .26) / .69)) : 0
    // A loaded windup releases over a fixed .30 s instead of chasing the
    // motor's fast windup decay, so the tuck hands off smoothly to the kick.
    // liveTuck stays live through a burst, so a second Shift still ramps its
    // own windup while the previous (finite) burstAge is counting down.
    const heldTuck = isBurst ? max(state.burstTuck * (1 - smooth(0, .30, burstAge)), state.liveTuck) : state.liveTuck
    const tuck = clamp(art * max(heldTuck, yank * .95), 0, 1.45)
    const trailSide = isBurst ? state.burstFoot : -1
    const extendA = extend * art
    const recoverA = recover * art

    // Torso: hips counter-bank against the chest and lag the turn, while the
    // spine_01/02/03 chain shares the twist and the neck takes the larger
    // share of the gaze lead.
    const chestRoll = clamp(state.chestBank * (.20 + .12 * rise) * art, -24, 24)
    const hipRoll = clamp(-state.hipBank * (S.hipLag ?? .56) * (.42 + .52 * rise) * art, -36, 36)
    const hipPitch = clamp(pick(1.4, -1.8, .5) - .8 * rise + tuck * 6 + brace * 4 + flare * 4.5 + pulse * .25 * art, -22, 34)
    const legFrame = turn(Z, hipRoll).multiply(turn(X, hipPitch))
    const hipYaw = clamp(state.hipTurn * 4.2 * art + state.lookHipYaw * .035 * art, -22, 22)
    const hipGoal = legFrame.clone().multiply(turn(Y, hipYaw))
    const chestPitch = clamp(pick(2.2, -5.5, -3.5) - 3.2 * rise - 11 * flare + 18 * brace + 8.5 * tuck - state.lookSlowPitch * .07 * art - .85 * pulse * art, -30, 58)
    const chestYaw = clamp(-(state.chestTurn * 6.5 + state.lookSlowYaw * .14) * art, -26, 26)
    const chestGoal = turn(Z, chestRoll).multiply(turn(X, chestPitch)).multiply(turn(Y, chestYaw))

    const relYaw = clamp(-(state.lookFastYaw * .72 * (.55 + .45 * artSafe) + turnCmd * 8.5 * art + drift * 2.2 * art), -62, 62)
    const headYaw = clamp(chestYaw + relYaw, -74, 74)
    let relPitch
    if (inFlight) {
      const horizon = 5 + 14 * pProne + 12 * pDive - 8 * rise
      relPitch = clamp((horizon - state.pitchGaze) - chestPitch, -56, 34)
    } else relPitch = pick(-5, -50, -42)
    relPitch = clamp(relPitch - state.lookFastPitch * .62 * (.55 + .45 * artSafe) + tuck * 11 + brace * 15 - flare * 2 - .55 * pulse * art, -64, 40)
    const headPitch = clamp(chestPitch + relPitch, -96, 82)
    const headRoll = clamp(chestRoll * .45 - state.chestBank * (.10 + .06 * rise) * artSafe, -28, 28)
    const headGoal = turn(Z, headRoll).multiply(turn(X, headPitch)).multiply(turn(Y, headYaw))

    // Pelvis weight shifts into the turn, dips with the tuck and settles back
    // under the hips for the air brake.
    const pelvisX = clamp(-(state.hipTurn * .011 + drift * .022) * art * (.35 + .65 * wBoost + .45 * wDive), -.038, .038)
    const pelvisY = restHip.y - .016 * tuck - .006 * flare + .003 * pulse * art
    const pelvisZ = restHip.z + .012 * tuck - .014 * flare - .006 * wBoost
    solver.pelvis.set(pelvisX, pelvisY, pelvisZ)
    solver.spine(hipGoal, chestGoal, headGoal)

    // Legs: hover floats with an offset lead/trail breath; boost streams the
    // legs back with a softer trailing knee; dive points both; turns open the
    // outside leg and draw the inside knee up.
    const legTurn = clamp(state.kneeTurn, -1.1, 1.1)
    for (const limb of limbs) {
      const s = limb.s
      const lead = s > 0
      const outside = max(0, legTurn * s)
      const inside = max(0, -legTurn * s)
      let lift = pick(lead ? 16 : -3, lead ? -5 : 2, lead ? 1.5 : -.5)
      let open = pick(lead ? 6 : 9, lead ? 5 : 7, lead ? 4 : 4.5)
      let out = pick(lead ? 6 : 9, lead ? 4 : 6, 3)
      let knee = pick(lead ? 38 : 25, lead ? 10 : 24, lead ? 5 : 9)
      let point = pick(-12, 5, 12)

      lift += wHover * rise * (lead ? 3 : .5)
      open += wHover * rise * 6
      out -= wHover * rise * 2
      knee -= wHover * rise * (lead ? 7 : 5)
      point += wHover * rise * 8

      // Slow breathing: the feet float a fraction behind the chest.
      lift += wHover * (lead ? 1.4 : 1.0) * sin(t * step - .45) * art
      knee += wHover * (lead ? 2.2 : 1.6) * sin(t * step - .85) * art
      open += wHover * .8 * sin(t * step - .2) * art
      point += wHover * .9 * sin(t * step - .65) * art
      knee += wBoost * 1.2 * sin(t * step - .55) * art
      lift += wBoost * .6 * sin(t * step - .25) * art

      lift -= wBoost * rush * (lead ? 5 : 3)
      knee = max(3, knee - wBoost * rush * (lead ? 2 : 8))
      point += wBoost * rush * 4

      lift += outside * (-3.5 * wHover - 4.5 * wBoost - 1.5 * wDive) * steerAmp
      open += outside * (7 * wHover + 10 * wBoost + 4 * wDive) * steerAmp
      knee -= outside * 2 * wHover * steerAmp
      lift += inside * (7 * wHover + 9 * wBoost + 4 * wDive) * steerAmp
      knee += inside * (15 * wHover + 20 * wBoost + 7 * wDive) * steerAmp
      open -= inside * (2.5 * wHover + 2 * wBoost) * steerAmp

      // Shift tuck and post-launch recovery.
      lift += tuck * (lead ? 44 : 36)
      knee += tuck * (S.knee ?? 74) * (lead ? .81 : .7)
      open += tuck * 5
      out += tuck * 4
      point -= tuck * 9
      lift -= extendA * (lead ? 15 : 10)
      knee -= extendA * (lead ? 22 : 14)
      point += extendA * 8
      open -= extendA * 1.5
      const lagLeg = s === trailSide ? 1 : .32
      knee += recoverA * 30 * lagLeg
      lift += recoverA * 12 * lagLeg
      point -= recoverA * 10 * lagLeg
      open += recoverA * 3 * lagLeg

      // Air brake flare and collision guard.
      lift += flare * (lead ? 36 : 30)
      knee += flare * (lead ? 20 : 16)
      open += flare * (lead ? 7 : 5)
      point -= flare * 14
      lift += brace * (lead ? 20 : 28)
      knee += brace * (lead ? 28 : 36)
      open -= brace * 2
      point -= brace * 10

      lift = clamp(lift, -82, 120)
      open = clamp(open, -8, 95)
      out = clamp(out, -25, 55)
      knee = clamp(knee, 2, 146)
      point = clamp(point, -55, 58)
      solver.leg(s, legFrame, lift, open, out, knee, point, 0)
    }

    // Arms: elbows are staggered into the turn, outside arm reaches while the
    // inside elbow folds; wrists and forearm twist follow the arms on a slower
    // damped clock. Hover floats, boost sweeps back, dive tucks tight, and Shift
    // folds the elbows in before throwing them downstream.
    const armTurn = clamp(state.armTurn, -1.15, 1.15)
    for (const limb of limbs) {
      const s = limb.s
      const lead = s > 0
      const slot = lead ? 1 : 0
      const outside = max(0, armTurn * s)
      const inside = max(0, -armTurn * s)
      let lift = pick(lead ? 22 : 18, lead ? -36 : -46, lead ? -55 : -50)
      let open = pick((S.spread ?? 27) + (lead ? 4 : 5), lead ? 20 : 17, lead ? 17 : 20)
      let cross = pick(lead ? 4 : 6, 2, 2)
      let bend = pick(lead ? 34 : 28, lead ? 16 : 11, lead ? 8 : 12)
      let twist = pick(lead ? 16 : 12, lead ? 22 : 18, lead ? 24 : 20)
      let wrist = pick(lead ? -8 : -4, lead ? -8 : -5, lead ? -10 : -7)
      let grip = pick(lead ? .10 : .07, .06, .05)

      lift += wHover * rise * 12 * (.6 + .4 * artSafe)
      open += wHover * rise * 7 * (.6 + .4 * artSafe)
      bend += wHover * rise * 3 * art

      // Hover breathing: arms lift and open on the inhale, with the right arm
      // and the wrist a beat behind the chest.
      open += wHover * (lead ? 1.7 : 1.3) * sin(t * step + .15) * art
      lift += wHover * (lead ? 1.1 : .8) * sin(t * step + .5) * art
      bend += wHover * (lead ? 2.2 : 1.7) * sin(t * step - .35) * art
      wrist += wHover * (lead ? 4 : 3) * sin(t * step - .95) * art
      twist += wHover * (lead ? 3.5 : 2.5) * sin(t * step - .6) * art
      open += wBoost * .5 * sin(t * step + .2) * art

      lift -= wBoost * rush * (lead ? 7 : 10)
      bend -= wBoost * rush * (lead ? 2 : 3)
      twist += wBoost * rush * 3 * art
      wrist -= wBoost * rush * 3 * art

      open += outside * (S.reach ?? 51) * (wHover + wBoost + .35 * wDive) * steerAmp
      lift += outside * (34 * wHover + 42 * wBoost + 12 * wDive) * steerAmp
      bend -= outside * (8 * wHover + 4 * wBoost + 2 * wDive) * steerAmp
      open -= inside * (4 * wHover + 4 * wBoost + 1.5 * wDive) * steerAmp
      lift += inside * (8 * wHover + 12 * wBoost + 3 * wDive) * steerAmp
      bend += inside * (16 * wHover + 20 * wBoost + 7 * wDive) * steerAmp
      cross += inside * (9 * wHover + 8 * wBoost + 3 * wDive) * steerAmp
      wrist += inside * 4 * steerAmp

      // Shift tuck: elbows draw in, then release into the burst. In the prone
      // Boost pose the tucked hands tuck forward under the ribs instead of
      // folding inward through the hips.
      lift += tuck * (24 + 12 * wBoost)
      open -= tuck * (lead ? 6 : 8) * (1 - .5 * wBoost)
      cross += tuck * (18 - 10 * wBoost)
      bend += tuck * 52
      twist += tuck * 4
      wrist += tuck * 8
      grip += tuck * .26
      lift -= extendA * (lead ? 32 : 26)
      open -= extendA * (lead ? 2 : 1)
      bend -= extendA * (lead ? 14 : 10)
      cross -= extendA * 4
      twist += extendA * 6
      wrist -= extendA * 6
      grip -= extendA * .02
      const lagArm = s === -trailSide ? 1 : .32
      lift += recoverA * 10 * lagArm
      bend += recoverA * 26 * lagArm
      open += recoverA * 5 * lagArm
      wrist -= recoverA * 6 * lagArm
      cross += recoverA * 4 * lagArm

      // Air brake spreads the arms; a collision folds them in front.
      open += flare * (lead ? 38 : 34)
      lift += flare * (lead ? 11 : 8)
      bend += flare * (lead ? 2 : -1)
      wrist += flare * 8
      lift += brace * 34
      open -= brace * 4
      cross += brace * 20
      bend += brace * 55
      grip += brace * .35
      wrist += brace * 4

      lift = clamp(lift, -100, 172)
      open = clamp(open, -10, 118)
      cross = clamp(cross, -25, 55)
      bend = clamp(bend, 2, 145)
      twist = clamp(twist, -10, 50)
      wrist = clamp(wrist, -38, 38)
      grip = clamp(grip, 0, .9)

      if (justReset) {
        state.wristFlex[slot] = wrist
        state.twistLag[slot] = twist
      } else {
        state.wristFlex[slot] = damp(state.wristFlex[slot], wrist, response * .78, dt)
        state.twistLag[slot] = damp(state.twistLag[slot], twist, response * .9, dt)
      }
      solver.arm(s, lift, open, cross, bend, grip, state.twistLag[slot], state.wristFlex[slot])
    }

    // Upstream freeFlight's release silhouettes (five staggered pairs) carry
    // forward launches: torso fold, one knee across, wrists trailing. Vertical
    // loads instead ride coast.js' Hermite release carry: torso and knees open
    // out through the crest while the fitted arms stay on the steering pose.
    if (isBurst) {
      const bankNorm = clamp(state.chestBank / 46, -1.2, 1.2)
      const stopGuard = (1 - .85 * stop) * (1 - .86 * brace)
      const overlayArt = sat(art)
      if (state.burstVertical) {
        const env = smooth(0, .24, burstAge) * (1 - smooth(.64, 1.12, burstAge))
        const wCoast = clamp(env * overlayArt * (.58 + .22 * (1 - pProne)) * stopGuard, 0, .9)
        if (wCoast > 1e-4) {
          const p = Math.min(1, burstAge / 1.35)
          vTmp.set(drift * 4, 26 - 50 * p, Math.max(14, speed))
          const beat = {
            variation: state.burstVariation, style: 0, age: burstAge,
            hand: state.burstLead, speed: Math.max(16, speed), vy: 26
          }
          // Vertical launches stay on the fitted steering arms while coast.js
          // supplies the Hermite torso carry and trailing heels/knees.
          guardedOverlay(wCoast, () => solver.coast.draw(beat, vTmp, bankNorm), false)
        }
      } else {
        const env = smooth(0, .32, burstAge) * (1 - smooth(.66, 1.06, burstAge))
        const wFree = clamp(env * overlayArt * (.28 + .12 * pProne) * (1 - .5 * pDive) * stopGuard, 0, .94)
        if (wFree > 1e-4) {
          vTmp.set(drift * 6, 0, Math.max(14, speed))
          const beat = {
            variation: state.burstVariation, style: state.burstStyle, age: burstAge,
            origin: 'release', rush: Math.max(.35, rush), foot: state.burstFoot,
            hand: state.burstFoot, chain: 0, vy: 2, fromWater: false, speed: Math.max(14, speed)
          }
          guardedOverlay(wFree, () => solver.free(beat, vTmp, bankNorm, 0, air, t))
        }
      }
    }

    // Exact legacy layers for the raised-palm Study stance and the planted Land.
    // The legacy animation used its own pulse frequency for the small head nod.
    const legacyPulse = Math.sin(t * 2.5)
    if (r > 1e-5) solver.overlay(r, () => drawLegacy(
      { r: 1, h: 0, b: 0, d: 0, l: 0, climb: 0 },
      { load: 0, stop: 0, drift: 0, rise: 0, steer: 0, spool: 0, brace: 0, pulse: legacyPulse, bank: 0, crouch: 0, flight: null }))
    if (l > 1e-5) solver.overlay(l, () => drawLegacy(
      { r: 0, h: 0, b: 0, d: 0, l: 1, climb: 0 },
      { load, stop, drift, rise, steer, spool, brace, pulse: legacyPulse, bank, crouch, flight: inFlight ? flight : null }))

    // flight.js point() writes the right arm's local quaternions straight from a
    // root-space aim direction, so it needs an unrotated shoulder parent. During
    // a palm-blast aim, cancel the spine_03 world orientation on the right
    // clavicle bone; the point() solve is then exact in root/world space.
    if (flight?.aiming) {
      const chain = ['hip', 'spine_01', 'spine_02', 'spine_03']
      const g = solver.bone(chain[0]).quaternion.clone()
      for (let i = 1; i < chain.length; i++) g.multiply(solver.bone(chain[i]).quaternion)
      solver.bone('shoulder_r').quaternion.copy(g.invert())
    }

    for (const limb of limbs) {
      limb.hand.scale.setScalar(S.hands ?? 1)
      limb.hip.scale.y = S.legs ?? 1
      limb.boot.scale.set(1, 1 / (S.legs ?? 1), 1).multiplyScalar(S.feet ?? 1)
    }

    // Root and camera-facing presentation are unchanged from the prototype.
    root.rotation.set(rad(pitch + 6 * climb), rad(-43 * b - 52 * d - 3 * r), rad(-9 * b + 13 * d - .6 * r + 25 * steer), 'YXZ')
    if (inFlight) root.rotation.set(rad(flight.pitch ?? 0), rad(load * 18), 0)
    root.position.x = .024 * r
    root.position.y = .06 + h * (S.bob ?? .045) * pulse * (.3 + .7 * artSafe) - .33 * crouch - .09 * spool + .04 * b + .008 * r
      - (inFlight ? .05 * Math.min(1.25, tuck) * (1 - l) : 0) + (inFlight ? .02 * extendA * pProne * (1 - l) : 0)

    hold.apply(t, dt, restart, { mode: mode === 'Land' ? 'land' : 'air', speed: b * 55 + d * 65, move: mode })
    root.getWorldQuaternion(suitFrame)
    const plumeAxis = outward => exhaust.set(outward, -1, -.1).applyQuaternion(suitFrame)
    const thrust = (.82 * h + 1.58 * b + .85 * d + .34 * rise + .35 * spool) * S.power * Math.max(0, 1 - .86 * brace)
    const ignition = flight?.mode === 'Windup' && spool > 0 ? MathUtils.smoothstep(spool, .46, .95) : 1
    backJet(t, thrust * Math.max(rise, b, d) * (S.pack ?? .67), S.width, flight, plumeAxis(0))
    for (const limb of limbs) {
      const { s, palmJet, soleJet } = limb
      const lead = s > 0
      const inside = Math.max(0, -steer * s)
      const palmPower = flight?.aiming && !lead ? 0 : (S.palm ?? .85)
      palmJet(t, thrust * palmPower * (1 - .35 * inside), S.width, flight, plumeAxis(.15 * s))
      soleJet(t, thrust * ignition, S.width, flight, plumeAxis(.045 * s))
    }


  }
}

// Bone-suffix helper kept local so the legacy layer can address shoulders/balls
// without relying on the solver's internals.
function sideSuffix(side) { return side > 0 ? '_l' : '_r' }
