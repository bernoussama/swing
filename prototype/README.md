# Peregrine

From the repository root, run `npm ci` once, then `npx vite --config prototype/vite.config.js`.
For a static build in `out/propulsion`, run `npx vite build --config prototype/vite.config.js`.

The viewer opens in Study, the raised-palm stance from the supplied reference. Press 1 through 4 for Hover, Boost, Dive and Land. Press 5 to return to Study or 6 to inspect both steering directions in Ascent. Select Land again to replay the impact. Drag to orbit, scroll or pinch to zoom, and press T to tune. Pause freezes the animation while you adjust the suit. Selecting a pose resumes it. Reloading clears slider changes.

## Flight playground

Open `/flight.html` on the same server. It builds the game's full city with its renderer, then flies Peregrine above the summit roof where the race starts. The default mode is **Momentum**. Press **M** to switch to Classic. Both modes share the same collision checks, camera and suit.

### Momentum

Catch the drone by flying within 10 m of it. The clock starts with your first movement. Cut across its turns or dive toward the river to meet it on the next bend. **R** retries from the summit. **J** switches between Intercept and free flight.

Hold W for thrust and steer with the mouse. Release W to brake, settle into powered hover and recharge. A tapped burst carries you for 0.4 seconds before the jets catch you. Hold C for a steep dive, then release it and aim up to spend speed on altitude. Fast turns need more room. A and D fire lateral jets, Space climbs, S brakes and X holds a powered hover. Tap Shift for an impulse or hold it for sustained boost. Overheating cuts boost until heat falls to 35%. An empty battery disables powered flight until it recharges to 18%. Without power you fall. The prototype uses Swingverse’s gravity of 23.5 m/s² and its 2.15× dive multiplier.

Press **T** to adjust body follow-through and separate hover, cruise and boost jet power. You can also tune gravity, lift speed, drag, turning force, thrust, battery, heat, drone speed and catch radius. Changes survive a retry and reset on reload. F fires the palm blast in either mode. The drone is a proximity target and takes no damage.

### Classic

Classic has unlimited energy.

| Control | Action |
|---|---|
| WASD | W follows the view into flight. A and D strafe while hovering. S moves backward. |
| Mouse | Look. Click for pointer lock, or drag |
| Space / C | Climb / descend |
| Shift + Space | Launch vertically. Steer with WASD. Release Space to transition into forward cruise, or release both keys to hover. |
| Shift | Tap for a directional burst or hold for fast cruise. A launch from hover starts with a knee lift. |
| Click (pointer locked) or F | Palm blast where the view points: the right arm aims, a beam runs to the first building or the blast range |
| R | Back to the summit |
| T | Debug panel: flight, burst, blast, camera, body, jet and suit constants |

[motion.js](motion.js) drives the windup, dash, turn, dive and air brake. The default windup lasts 0.22 seconds, and the brake lasts 0.68 seconds. Releasing the controls opens the arms and brings the feet forward. The mouse controls the view independently of the direction of travel. The camera rolls with a bank and moves closer as the suit settles. T opens live controls for the timing, knee lift, lean, camera follow and trail duration.

[motor.js](motor.js) combines cruise velocity and a decaying surge before sweeping the body through the city's [collision geometry](../src/game/motion/geometry.js). Cruise redirects momentum through turns. The motor keeps the boots above the river and lets the suit land on solid surfaces. Boot trails are off by default. Raising the trail duration in the debug panel enables [wake.js](wake.js) to draw each boot's recent path. The flight playground uses the city's sun, shadows and final rendering pass. The swing game is unchanged.

Use **T** to tune ascent steering, outside arm reach, climb view and distance, palm and back thrust, and launch vapor.

The suit braces on approach and recoils according to the speed lost into a wall. Sliding along it keeps the remaining velocity. Hard landings bend the knees further than slow touchdowns. Under **T → Contact**, adjust how early the suit braces, recovery time, recoil, camera shake and impact effects. **Jets** controls speed lines, exhaust glow and trail duration.

Run `node --test prototype/*.test.mjs` for movement and collision tests.

## Character pipeline

[body.py](body.py) imports the game's [person builder](../scripts/person.py) and [Kai's body parameters](../scripts/people/kai.json). It retains the body under the jacket. The viewer omits covered surfaces beneath the chest plate. The helmet replaces the face. The viewer uses the MakeHuman game-engine skeleton with Swingverse bone names and the native MakeHuman bind pose. This avoids a dependency on the separately distributed Carla and Nathan archives. The viewer has no walk clip.

[The suit](suit.js) uses the game's [cutting table](../src/player/atelier.js) to stitch the weighted body, fitted panels, seam cords and [shoes](../src/player/shoes.js) into one skinned mesh. [Sleeves](sleeves.js) follow [the upstream tailoring method](../src/player/tailor.js) from the shoulder through the wrist. The cloth, trim and outer plates share a surface and skin weights. [Boots](boots.js) adapt the footprint, tread, upper and triangle sampling from upstream revision `8ccc19f`. The sole meets the toe box along a shared outline. The shin panels, tongue and instep plates follow the underlying shoe surface. The flight rig uses its lower leg bone in place of the original shin twist bone. [Cavities](../src/player/occlusion.js) bakes crevice shading. The [Silk & ink shader](../src/player/layers.js) paints the mesh. The viewer feeds [suit dyes](armor.glsl) into the shader before it computes textile folds, grain, reflected light and ink. It softens the metal highlight for close inspection, adds visor light and uses opaque alpha for this standalone canvas. The city and final compositing pass stay outside the viewer.

The [front texture sheet](armor.png) and [rear texture sheet](armor-back.png) were generated with Imagegen from the supplied suit reference. The viewer samples the fabric and leg tiles. Elbow and forearm plates follow the sleeve cut. Each glove has a layered back plate, joint lines measured along the fingers and a palm port aligned with the jet. The torso uses a ribbed base with fitted breast, back and abdominal plates. The [helmet](helmet.js) has a fitted liner, raised crown, recessed visor and separate cheek and jaw plates. The shoulders and waist guard use overlapping strips fitted to the sleeve and bodice patterns. Leg panels and knee bands use bind coordinates on the weighted body so the trim bends with the joint. The knee guards use shader detail.

[Poses](poses.js) use a [flight rig](flight-rig.js) fitted to the existing skeleton. It adapts the joint rotations to the measured limb directions and runs the original [coast](../src/player/coast.js) and [free flight](../src/player/performance.js) pose routines during burst recovery. The head leads a turn, followed by the chest and hips. Swingverse's [pose holder](../src/player/cadence.js) controls the animation timing. Add `?twos=0` to compare continuous motion. The [jets](thrust.js) follow the palms and shoes. The viewer previews poses in place. It does not run the game motor or change the map.

## Rebuilding the included body

The bundled GLB uses [MPFB 2 data](https://github.com/makehumancommunity/mpfb2/tree/0bf1118c5918b60c6f86c7ad7f05fa3cf1012613/src/mpfb/data) from MakeHuman ([CC0](https://github.com/makehumancommunity/mpfb2/blob/0bf1118c5918b60c6f86c7ad7f05fa3cf1012613/LICENSE.ASSETS.md)). To regenerate it with Python and NumPy, run these commands from the repository root in a fresh checkout.

```sh
git clone https://github.com/makehumancommunity/mpfb2.git out/mpfb
git -C out/mpfb checkout 0bf1118c5918b60c6f86c7ad7f05fa3cf1012613
python3 -B prototype/body.py out/mpfb/src/mpfb/data
```
