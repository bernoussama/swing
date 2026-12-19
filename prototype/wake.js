import * as T from 'three'

// A pair of camera-facing, additive contrails for the boot nozzles.
//
//   const trails = wake(scene)
//   trails.step(dt, [leftBoot, rightBoot], thrust, .19, {speed, glow})
//   trails.reset()  // after teleporting or restarting the player
//
// `feet` are the two world-space nozzle positions. `strength` (0..1) is the
// current emission (0 lets the existing trail fade out over `life` seconds).
// The optional `fx` ({speed: 0..1, glow: 0..2}) widens the exhaust and shifts
// it from a slim blue thread to a broad violet-blue plume; when it is omitted
// the speed follows `strength`. Geometry and shader buffers are fixed-size;
// step() allocates nothing.

const CAP = 48       // samples kept per nozzle (newest first)
const MAX_NEW = 8    // sub-samples added in one long frame
const SPACING = 6    // target samples per trail life

const vertexShader = /* glsl */`
  attribute vec3 aDir;
  attribute float aSide;
  attribute float aT;
  attribute float aPower;
  uniform float uWidth;
  uniform float uSpeed;
  varying float vSide;
  varying float vT;
  varying float vPower;
  varying float vNear;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 dir = (modelViewMatrix * vec4(aDir, 0.0)).xyz;
    // Screen-space perpendicular of the trail direction: the ribbon always
    // faces the camera without reading the camera on the CPU.
    vec2 p = vec2(-dir.y, dir.x);
    float l = length(p);
    vec2 perp = l > 1e-5 ? p / l : vec2(0.0, 1.0);
    float dist = max(-mv.z, 0.0);
    float s = clamp(uSpeed, 0.0, 1.0);
    // Slender at the nozzle, fullest just behind it, then tapered to nothing.
    float body = mix(0.5, 1.0, smoothstep(0.0, 0.11, aT)) * pow(max(1.0 - aT, 0.0), mix(0.64, 0.86, s));
    // The soft envelope opens up with speed: wide luminous engine wash.
    float width = uWidth * mix(1.0, 1.9, s) * body * mix(0.6, 1.16, aPower);
    // Sweep past the lens: thin out and fade instead of filling the screen.
    float near = smoothstep(0.25, 1.5, dist);
    mv.xy += perp * (width * near * aSide);
    gl_Position = projectionMatrix * mv;
    vSide = aSide;
    vT = aT;
    vPower = aPower;
    vNear = smoothstep(0.45, 1.9, dist);
  }`

const fragmentShader = /* glsl */`
  uniform float uTime;
  uniform float uSpeed;
  uniform float uGlow;
  varying float vSide;
  varying float vT;
  varying float vPower;
  varying float vNear;
  void main(){
    float s = clamp(uSpeed, 0.0, 1.0);
    float x = abs(vSide);
    float edge = 1.0 - smoothstep(0.70, 1.0, x);
    // Three nested falls: white-hot core, charged blue body, violet wash.
    float core = exp(-mix(28.0, 20.0, s) * x * x) * edge;
    float mid = exp(-mix(7.5, 4.6, s) * x * x) * edge;
    float halo = exp(-mix(3.4, 2.1, s) * x * x) * edge;
    float age = pow(max(1.0 - vT, 0.0), 1.25);
    float fresh = exp(-vT * 4.5);
    float shimmer = 0.9 + 0.1 * sin(vT * 38.0 - uTime * 52.0);
    float wisp = 0.86 + 0.14 * sin(vT * 27.0 - uTime * 17.0 + vSide * 3.0 + 1.3);
    float energy = (core * (1.75 + 0.45 * fresh) + mid * (0.5 + 0.22 * s) + halo * (0.26 + 0.14 * s) * wisp);
    energy *= age * shimmer * vPower * vNear * uGlow * 1.15;
    // Cyan-white at the nozzle, cobalt along the core, violet in the halo/tail.
    vec3 violet = mix(vec3(0.4, 0.13, 1.0), vec3(0.47, 0.17, 1.0), vT);
    vec3 cobalt = mix(vec3(0.07, 0.42, 1.0), vec3(0.16, 0.36, 0.98), smoothstep(0.2, 0.95, vT));
    vec3 hot = vec3(0.86, 0.97, 1.0);
    vec3 col = mix(violet, cobalt, smoothstep(0.1, 0.58, mid + core * 0.5));
    float heat = clamp(core * (0.42 + 0.72 * fresh) + 0.08 * (1.0 - vT), 0.0, 1.0);
    col = mix(col, hot, smoothstep(0.3, 0.92, heat));
    // Premultiplied additive (blend ONE, ONE).
    gl_FragColor = vec4(col * energy, clamp(energy, 0.0, 1.0));
  }`

// Fixed-capacity ribbon mesh: two vertices per sample, static index buffer.
function ribbon(material) {
  const geo = new T.BufferGeometry()
  const position = new Float32Array(CAP * 2 * 3)
  const dir = new Float32Array(CAP * 2 * 3)
  const side = new Float32Array(CAP * 2)
  const t = new Float32Array(CAP * 2)
  const power = new Float32Array(CAP * 2)
  for (let i = 0; i < CAP; i++) {
    side[i * 2] = -1
    side[i * 2 + 1] = 1
  }
  const index = new Uint16Array((CAP - 1) * 6)
  for (let i = 0; i < CAP - 1; i++) {
    const a = i * 2, o = i * 6
    index[o] = a
    index[o + 1] = a + 1
    index[o + 2] = a + 2
    index[o + 3] = a + 1
    index[o + 4] = a + 3
    index[o + 5] = a + 2
  }
  geo.setAttribute('position', new T.BufferAttribute(position, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('aDir', new T.BufferAttribute(dir, 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('aSide', new T.BufferAttribute(side, 1))
  geo.setAttribute('aT', new T.BufferAttribute(t, 1).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('aPower', new T.BufferAttribute(power, 1).setUsage(T.DynamicDrawUsage))
  geo.setIndex(new T.BufferAttribute(index, 1))
  geo.setDrawRange(0, 0)
  const mesh = new T.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.visible = false
  return { mesh, geo, position, dir, t, power }
}

// One nozzle's sample history, newest at index 0.
function stream(material) {
  const strip = ribbon(material)
  return {
    ...strip,
    x: new Float32Array(CAP),
    y: new Float32Array(CAP),
    z: new Float32Array(CAP),
    age: new Float32Array(CAP),
    recorded: new Float32Array(CAP),
    count: 0,
    primed: false,
    px: 0, py: 0, pz: 0
  }
}

export function wake(scene) {
  const uTime = { value: 0 }
  const uWidth = { value: 0.11 }
  const uSpeed = { value: 0.5 }
  const uGlow = { value: 1 }
  const material = new T.ShaderMaterial({
    uniforms: { uTime, uWidth, uSpeed, uGlow },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.CustomBlending,
    blendEquation: T.AddEquation,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.OneFactor,
    blendDstAlpha: T.OneFactor
  })
  const streams = [stream(material), stream(material)]
  for (const s of streams) scene.add(s.mesh)

  let now = 0

  function reset() {
    now = 0
    uTime.value = 0
    uSpeed.value = 0.5
    uGlow.value = 1
    for (const s of streams) {
      s.count = 0
      s.primed = false
      s.mesh.visible = false
      s.geo.setDrawRange(0, 0)
    }
  }

  // Advance the trails by dt seconds from the current nozzle positions.
  function step(dt, feet, strength = 1, life = 0.19, fx) {
    dt = +dt
    if (!(dt > 0)) return
    const L = life > 0 ? Math.min(+life, 2) : 0.19
    const emit = Math.min(1, Math.max(0, +strength || 0))
    const speed = fx && Number.isFinite(fx.speed) ? Math.min(1, Math.max(0, fx.speed)) : emit
    const glow = fx && Number.isFinite(fx.glow) ? Math.min(2, Math.max(0, fx.glow)) : 1
    // A long hitch: don't draw a chord across stale history.
    const hitch = dt > Math.max(0.25, L * 1.5)
    now += dt
    uTime.value = now
    uSpeed.value = speed
    uGlow.value = glow
    const spacing = L / SPACING

    for (let f = 0; f < 2; f++) {
      const s = streams[f], p = feet[f]
      const cx = p.x, cy = p.y, cz = p.z
      const dx = cx - s.px, dy = cy - s.py, dz = cz - s.pz
      const jump = s.primed && dx * dx + dy * dy + dz * dz > (2.5 + 220 * dt) ** 2
      const chain = s.primed && !jump && !hitch

      // Sub-sample long frames along the straight move so the ribbon stays
      // dense at low frame rates. Zero strength only needs the detach point.
      const n = chain && emit > 0 ? Math.max(1, Math.min(MAX_NEW, Math.ceil(dt / spacing))) : 1
      const keep = chain ? Math.min(s.count, CAP - n) : 0
      if (keep > 0) {
        s.x.copyWithin(n, 0, keep)
        s.y.copyWithin(n, 0, keep)
        s.z.copyWithin(n, 0, keep)
        s.age.copyWithin(n, 0, keep)
        s.recorded.copyWithin(n, 0, keep)
        for (let i = n; i < n + keep; i++) s.age[i] += dt
      }
      for (let j = 0; j < n; j++) {
        const k = j / n
        s.x[j] = chain ? cx + (s.px - cx) * k : cx
        s.y[j] = chain ? cy + (s.py - cy) * k : cy
        s.z[j] = chain ? cz + (s.pz - cz) * k : cz
        s.age[j] = chain ? dt * k : 0
        s.recorded[j] = emit
      }
      s.count = keep + n
      s.px = cx; s.py = cy; s.pz = cz
      s.primed = true

      // Drop samples that outlived `life`; they are the oldest at the tail.
      let active = 0, lit = false
      while (active < s.count && s.age[active] < L) {
        if (s.recorded[active] > 0) lit = true
        active++
      }

      if (active < 2 || !lit || glow <= 0.001) {
        s.mesh.visible = false
        s.geo.setDrawRange(0, 0)
        continue
      }
      const pos = s.position, dir = s.dir, tv = s.t, pw = s.power
      for (let i = 0; i < active; i++) {
        const v = i * 2, o = v * 3
        const x = s.x[i], y = s.y[i], z = s.z[i]
        pos[o] = pos[o + 3] = x
        pos[o + 1] = pos[o + 4] = y
        pos[o + 2] = pos[o + 5] = z
        // Tangent from the neighbouring samples (older minus newer).
        const a = i > 0 ? i - 1 : 0
        const b = i + 1 < active ? i + 1 : active - 1
        const ax = s.x[b] - s.x[a], ay = s.y[b] - s.y[a], az = s.z[b] - s.z[a]
        dir[o] = dir[o + 3] = ax
        dir[o + 1] = dir[o + 4] = ay
        dir[o + 2] = dir[o + 5] = az
        const age = Math.min(1, Math.max(0, s.age[i] / L))
        tv[v] = tv[v + 1] = age
        pw[v] = pw[v + 1] = s.recorded[i]
      }
      s.geo.attributes.position.needsUpdate = true
      s.geo.attributes.aDir.needsUpdate = true
      s.geo.attributes.aT.needsUpdate = true
      s.geo.attributes.aPower.needsUpdate = true
      s.geo.setDrawRange(0, (active - 1) * 6)
      s.mesh.visible = true
    }
  }

  return { step, reset }
}
