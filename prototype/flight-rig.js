import * as T from 'three'
import { V, X, Y, Z, PI, sin, max, sat } from '../src/player/atelier.js'
import { coast } from '../src/player/coast.js'
import { freeFlight } from '../src/player/performance.js'

// Solver layer for the flight playground. The MakeHuman game-engine skeleton
// uses identity bind rotations, so upstream's global pose deltas apply directly.
// The rest directions differ from the scan rig, so level/bend/hip/knee frames are
// measured from the fitted joints rather than hard-coded to 45 degrees.

const D = PI / 180
const Q = () => new T.Quaternion()
const down = V(0, -1, 0)
const key = side => side > 0 ? '_l' : '_r'
const turn = (axis, degrees) => Q().setFromAxisAngle(axis, degrees * D)
const pitch = angle => turn(X, angle)
const yaw = angle => turn(Y, angle)
const roll = angle => turn(Z, angle)

function palmFrame(normal, along) {
  const across = along.clone().cross(normal).normalize()
  return Q().setFromRotationMatrix(new T.Matrix4().makeBasis(across, normal.clone().negate(), along))
}

export function createFlightRig({ root, table, limbs, spine, head }) {
  const bodyBone = name => table.bones[table.index[name]]
  const limbFor = new Map()
  const align = (a, b) => Q().setFromUnitVectors(
    table.joint(b.name).sub(table.joint(a.name)).normalize(), down)

  for (const limb of limbs) {
    const { arm, elbow, hand, normal, middle, hip, knee } = limb
    const side = limb.s > 0 ? '_l' : '_r'
    // Fingers keep the MakeHuman palm bend plane with upstream's curl timing.
    limb.fingers = []
    limb.thumb = table.bones[table.index['thumb_01' + side]]
    for (const digit of ['index', 'middle', 'ring', 'pinky', 'thumb']) {
      const name = digit + '_01' + side
      const along = table.joint(digit + '_02' + side).sub(table.joint(name))
      const axis = along.cross(normal).normalize()
      for (const [i, angle] of [30, 62, 40].entries()) {
        const bone = table.bones[table.index[digit + '_0' + (i + 1) + side]]
        limb.fingers.push({ bone, axis, angle: angle * D * (digit === 'thumb' ? .45 : 1) })
      }
    }
    limb.rest = {
      arm: align(arm, elbow),
      elbow: align(elbow, hand),
      hand: palmFrame(normal, middle).invert(),
      hip: align(hip, knee),
      knee: align(knee, limb.boot)
    }
    limbFor.set(limb.s, {
      limb, side,
      arm: limb.rest.arm, elbow: limb.rest.elbow,
      hip: limb.rest.hip, knee: limb.rest.knee
    })
  }

  const spineBone = spine
  const headBone = head
  const hipBone = bodyBone('hip')
  const hipRest = hipBone.position.clone()
  const goals = new Map()
  const chest = Q()

  // Upstream pose(name, rotation) with identity bind rotations. The cached goal
  // is the bone's global orientation delta; local = parentGoal^-1 * goal.
  function pose(name, rotation) {
    const bone = bodyBone(name)
    const parent = bone.parent
    const parentGoal = parent && parent.isBone ? goals.get(parent) : null
    const goal = rotation.clone()
    goals.set(bone, goal)
    bone.quaternion.copy(goal)
    if (parentGoal) bone.quaternion.premultiply(parentGoal.clone().invert())
  }

  // Absolute hip placement in the skeleton's metre coordinates, matching
  // acrobat.js/coast.js/performance.js' pelvis.set(x, y, z).
  const pelvis = {
    set(x, y, z) { hipBone.position.set(x, y, z) },
    rest() { hipBone.position.copy(hipRest) }
  }

  // Upstream acrobat.js spine solver: waist twist is shared by spine_01/02/03,
  // and the neck takes 61% of the gaze lead before the head.
  function spinePose(hip, shoulders, headPose) {
    chest.copy(shoulders)
    pose('hip', hip)
    const low = hip.clone().slerp(chest, .36)
    const mid = hip.clone().slerp(chest, .76)
    pose('spine_01', low)
    pose('spine_02', mid)
    pose('spine_03', chest)
    pose('neck', chest.clone().slerp(headPose, .61))
    pose('head', headPose)
  }

  // Upstream acrobat.js leg solver. Unlike the old direct bone rotations the
  // ankle inherits the thigh + knee turn, so the boot stays anatomical through
  // a tuck, dive and trailing-leg recovery. Rest frames align the fitted leg
  // to the canonical straight-down axis.
  function legPose(side, frame, lift, open, out, knee, point, bank = 0) {
    const { side: k, hip, knee: shinRest } = limbFor.get(side)
    const thigh = frame.clone().multiply(yaw(side * out)).multiply(pitch(-lift)).multiply(roll(side * open))
    const shin = thigh.clone().multiply(pitch(knee))
    const ankle = shin.clone().multiply(pitch(point)).multiply(roll(side * bank))
    pose('upperleg' + k, thigh.multiply(hip))
    pose('lowerleg' + k, shin.multiply(shinRest))
    pose('foot' + k, ankle)
    pose('ball' + k, ankle)
  }

  function fingers(side, grip) {
    const { limb } = limbFor.get(side)
    for (const { bone, axis, angle } of limb.fingers) bone.quaternion.setFromAxisAngle(axis, angle * grip)
    // Open hands carry a slight thumb fan; the legacy Study pose overwrites it.
    if (limb.thumb) limb.thumb.quaternion.premultiply(turn(limb.normal, side * (1 - sat(grip)) * 9))
  }

  function clavicle(side, lift, reach) {
    const k = key(side)
    const axis = chest.clone().multiply(yaw(-side * reach)).multiply(roll(side * lift))
    // main.js point() writes the right upperarm local quaternion directly and
    // relies on its shoulder parent being unrotated (chest-relative rest). Keep
    // the right clavicle bone at rest so world-space aiming stays exact; the
    // reach/lift still shapes the arm axis. The left shoulder can elevate freely.
    pose('shoulder' + k, side < 0 ? chest.clone() : axis)
    return axis
  }

  // Upstream acrobat.js arm solver, with the fitted arm/forearm frames. The
  // palm roll is shared with the lowerarm (as the prototype already did) so the
  // sleeve does not pinch at the wrist.
  const TWIST_SHARE = .54
  function elbow(side, axis, bend, grip, twist, wrist, flat, away = 0, thrust = 0) {
    const { side: k, arm, elbow: foreRest } = limbFor.get(side)
    const upper = axis.clone().multiply(arm)
    const fore = axis.clone().multiply(pitch(-bend))
    const foreGoal = fore.clone().multiply(foreRest)
    let handFrame
    if (flat) handFrame = flat.clone()
    else {
      handFrame = fore.clone().multiply(yaw(-side * twist)).multiply(pitch(-wrist))
      if (away) handFrame.multiply(roll(side * away))
    }
    const palmGoal = handFrame.clone().multiply(foreRest)
    // In powered flight the open palm is the nozzle. Use the measured
    // palm frame so the fingers extend forward and the pad faces aft.
    if (thrust > 0) {
      const pad = fore.clone().multiply(pitch(38 + wrist * .6))
        .multiply(roll(-side * 9)).multiply(limbFor.get(side).limb.rest.hand)
      palmGoal.slerp(pad, thrust)
    }
    // Roll component of the palm's relative rotation around the forearm.
    const axisVector = down.clone().applyQuaternion(fore)
    const delta = palmGoal.clone().multiply(foreGoal.clone().invert())
    const sign = delta.w < 0 ? -1 : 1
    const projected = sign * (delta.x * axisVector.x + delta.y * axisVector.y + delta.z * axisVector.z)
    const angle = clamp(2 * Math.atan2(projected, sign * delta.w), -1.15, 1.15)
    if (Math.abs(angle) > 1e-5) foreGoal.premultiply(Q().setFromAxisAngle(axisVector, angle * TWIST_SHARE))
    pose('upperarm' + k, upper)
    pose('lowerarm' + k, foreGoal)
    pose('hand' + k, palmGoal)
    fingers(side, grip)
  }

  function armPose(side, lift, open, cross, bend, grip, twist, wrist, thrust = 0) {
    clavicle(side, .15 * open + .114 * max(lift, 0) - 3, 10 * sin(lift * D))
    const axis = chest.clone().multiply(pitch(-lift)).multiply(roll(side * open)).multiply(yaw(-side * cross))
    elbow(side, axis, bend, grip, twist, wrist, null, 0, thrust)
  }

  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value))
  const prepare = () => {}
  // Real upstream curve/pose families bound to this fitted skeleton:
  // coast.js (Hermite release carry / trailing wrists, heels, hips) and
  // performance.js (five staggered free-flight silhouette pairs).
  const coasting = coast({ spine: spinePose, pelvis, leg: legPose, arm: armPose, pitch, yaw, roll })
  const free = freeFlight({ spine: spinePose, pelvis, leg: legPose, arm: armPose, pitch, yaw, roll, prepare })

  const bones = table.bones
  const savedQ = bones.map(() => Q())
  const savedHip = V()
  // Upstream acrobat.js overlay: capture the base skeleton, draw the layer,
  // then slerp the local joints (and hip placement) toward the layer.
  function overlay(weight, draw) {
    if (!(weight > 1e-5)) return
    if (weight >= 1 - 1e-6) { draw(); return }
    for (let i = 0; i < bones.length; i++) savedQ[i].copy(bones[i].quaternion)
    savedHip.copy(hipBone.position)
    draw()
    // The drawn pose is live on the bones; slerp it back toward the captured
    // base by (1 - weight), matching upstream's overlay(b.quaternion.slerp(lower, 1 - strength)).
    for (let i = 0; i < bones.length; i++) bones[i].quaternion.slerp(savedQ[i], 1 - weight)
    savedHip.lerp(hipBone.position, weight)
    hipBone.position.copy(savedHip)
  }

  return {
    root, table, limbs, bones, limbFor, rest: limbFor, hipRest, hipBone, spineBone, headBone,
    bone: bodyBone, pose, pelvis, spine: spinePose, leg: legPose, arm: armPose, clavicle, elbow, fingers,
    prepare, coast: coasting, free, overlay, goals
  }
}

export { V, X, Y, Z, turn, pitch, yaw, roll, key }
