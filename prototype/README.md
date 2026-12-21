# Jetverse

The suit viewer, **T** tuning panel, **F3** performance overlay and collision visualization (`?hits=1`) are local dev-server tools only. All builds, including beta, omit them. Players can change difficulty with **L** and graphics with **G**.

From the repository root, run `npm ci` once, then `npx vite --config prototype/vite.config.js`.
For a static build in `out/propulsion`, run `npx vite build --config prototype/vite.config.js`.

### Publish Jetverse

From the repository root, `npm run build:jetverse` prepares the public site with flight at `/` and the social preview at `/preview.jpg`. After authenticating the Cloudflare CLI for the `bernoussama.com` zone, run `npm run deploy:jetverse` to build and publish to `jet.bernoussama.com`. The separate `prototype/deploy` project pins `cf` and does not use Swingverse’s Wrangler configuration.

### Leaderboards

Checkpoints has one board for each city and difficulty. Press **B** to open it, or finish the built-in course and it opens by itself. A time is sent only when the player presses **Post time**. Custom courses and Intercept keep local results only.

The Worker in `prototype/deploy` runs Swingverse’s [race leaderboard](../worker/race.js) unchanged and swaps in Jetverse’s [courses](courses.js) as it is bundled. Times are stored in the `jetverse-race` D1 database, made from [race.sql](../worker/race.sql). The run’s clock is the browser’s own, so the server refuses only impossible times. Raise `edition` in `courses.js` if a course or the flight model changes enough that old times no longer compare.

### Analytics

On `jet.bernoussama.com`, Jetverse loads the supported tracker:

```html
<script defer src="https://stats.bernoussama.com/a.js" data-website-id="01a294e3-e641-714d-a04b-57792f664049" data-domains="jet.bernoussama.com"></script>
```

The website ID lives in [`umami.js`](umami.js). Local and test sessions do not inject the script. Gameplay events go through `window.umami.track` after the script loads. Tracking never throws into the game.

Tracked events: a visit on the title screen, the chosen city, a successful flight start, Momentum/Classic mode, the current mission, difficulty, course-maker use, and mission outcomes. Outcomes include Intercept catch time, Checkpoints finish time, checkpoint depth, whether the course was custom, and retries or a wrecked pack. Each outcome also sends one `run` line that keeps city, mode, mission, course, difficulty, result, time and checkpoint depth together, because the stats dashboard lists each property on its own. The client does not send key presses, identifiers, custom orb coordinates or per-frame data. Leaderboards are out of scope.

Run `node --test prototype/umami.test.mjs` for the mocked analytics checks.

The viewer opens in Study, the raised-palm stance from the supplied reference. Press 1 through 4 for Hover, Boost, Dive and Land. Press 5 to return to Study or 6 to inspect both steering directions in Ascent. Select Land again to replay the impact. Drag to orbit, scroll or pinch to zoom, and press T to tune. Pause freezes the animation while you adjust the suit. Selecting a pose resumes it. Reloading clears slider changes.

## Flight

Open `/flight.html` on the same server. Select a city and graphics, then press **Start flight** to load it. **Auto**, **High** and **Low** are Swingverse’s quality modes: Auto times the first view to choose where to start, then watches frame times and sheds resolution, then shadows and draw distance. The browser remembers the choice. Press **G** in flight to cycle it. Press **?** to pause and view the controls. The default mode is **Momentum**. Press **M** to switch to Classic. Both modes share the same collision checks, camera and suit.

### Momentum

The first flight in a browser teaches launch, boost and brake before the drone moves, then lets you catch a slower one. **Enter** skips it. Clear `jet-first-flight` from local storage to see it again.

Catch the drone by flying within 10 m of it. The clock starts with your first movement. Cut across its turns or dive toward the river to meet it on the next bend. **R** repairs the suit and retries from the current start. **J** cycles through Intercept, Checkpoints and free flight.

In Checkpoints, leave the summit roof to start the clock. Fly through all 24 Summit Run checkpoints in order. Pass under the rail deck, turn right along the river and thread the three staggered openings in the waterfront tunnel. Follow the pipes through the gantry and both factory doors. Cross each opening inside the sphere. The bright sphere is next and the faint one previews the following turn. The green sphere finishes the run. **R** restarts. Split differences compare against your fastest completed flight in this browser.

Hold W to fly forward or S to fly backward. Steer with the mouse. Release either key to brake and settle into powered hover. A tapped burst carries you for 0.4 seconds before the jets catch you. Hold C for a steep dive, then release it and aim up to spend speed on altitude. Fast turns need more room. A and D fire lateral jets, Space climbs and X holds a powered hover. Tap Shift for an impulse or hold it for sustained boost.

Press **L** or use **T → Difficulty** to change levels and restart. Easy has unlimited boost. Medium is the default and adds heat. Hard adds battery drain and recharge. Checkpoint records are separate for each level. Overheating cuts boost until heat falls to 80%. An empty battery disables powered flight until it recharges to 18%. Without power you fall. The prototype uses Swingverse’s gravity of 23.5 m/s² and its 2.15× dive multiplier.

**Cornering.** Keep W held and release Shift before turning. Aim through the exit and press Shift again as the suit lines up. A burst within 30° of your flight path gives the strongest steering assist. It tapers to zero at 60°. Press F or left-click in a tight bend for extra steering through the middle of the spin. **T → Momentum** lets you tune all three assists.

**Free fall.** Hold V or the right mouse button to cut all thrusters at any speed, even while hovering. With thrust cut, the suit cools twice as fast. Gravity pulls you down while you keep your existing momentum. Release with no movement keys held to brake and hover. Hold W as you release to redirect toward the camera. Under **T**, adjust free fall pitch, arm spread, thrust recovery turn rate and speed loss per 90°.

Press **T** to adjust body follow-through and separate hover, cruise and boost jet power. You can also tune gravity, lift speed, drag, turning force, thrust, battery, heat, drone speed and catch radius. Changes survive a retry and reset on reload. Left-click or press F to spin once around the suit’s long axis in either mode. The camera stays steady. In Momentum, spinning helps you steer during powered turns. Adjust the duration under T → Spin. The drone is a proximity target and takes no damage.

### Flight HUD

Press **H** to hide or restore the flight instruments. The browser remembers this setting. The left side shows speed, vertical speed, damage and remaining thrust. The right side shows Shift boost, heat on Medium and Hard, and battery on Hard.

- **Cooling** locks boost until heat falls to 80%. Normal thrust still works. Adjust **Boost recovery heat (%)** under **T → Momentum**.
- **Charging** locks powered flight until the battery reaches 18%.
- **Hold only** means you can sustain boost but cannot pay for a tap. A tap costs 12 battery units. The HUD shows the percentage required at your current capacity.
- **Cut off** means V or right mouse is held. Release it to restore thrust. Release X to leave hover lock.

A red flash marks a damaging hit. The warning shows the damage added by that hit. At maximum damage the pack breaks apart. Retry with **R** to restore it.

### Momentum challenges

Pass within 4 m of a solid at 26 m/s or faster. Stay close for at least 2 m and exit cleanly to earn a near miss. Each pass removes up to 18 percentage points of heat and restores up to 18 points of battery on levels that use them. Easy counts passes. Spin as you resume forward thrust after free fall to retain more speed. Mid-spin, glancing hits do 70% less damage.

An impact above 10 m/s damages the pack according to the speed into the surface. Thrust and turning weaken as damage rises. At 60% the back jet shuts down and catches fire. At 100% it explodes once. The remaining jets provide 42% forward and boost thrust. Press **R** to repair and restart. **T** adjusts damage, near misses, spin protection and sound volume.

Press **F3** in either flight mode to toggle performance stats independently of **H**. FPS and frame time average the last half-second. Draw calls and triangles count the latest frame. GPU memory estimates tracked WebGL allocations, not total device usage.

### Maps

The bottom-left map rotates with the camera and zooms out as you speed up. Taller buildings appear warmer. Teal marks the drone or checkpoint. **H** hides the map with the instruments.

Press **N** or click the minimap to pause and open the city map. Drag to pan, scroll to zoom, or press **0** to recenter. Click a destination and confirm to end the current run and hover above a nearby roof or street in Free flight. **N** or **Esc** closes the map without moving.

### Course maker

Use **J** to choose Checkpoints or Intercept, then **P** to edit. The [maker](maker/maker.js) adapts Swingverse’s course editor from upstream revision `e9239ac`. The browser keeps a separate draft and active route for each mode.

1. Fly with **WASD**, **Space** and **C**. Hold **Shift** for speed. Look with the arrow keys or click to capture the mouse.
2. Press **E** to set your starting position. Fly at least 30 m away and press **E** again to place an orb. Place up to 30. **Backspace** removes the last one.
3. Press **Enter** to fly the course. Checkpoints follows the numbered orbs in order. Intercept needs at least three orbs. The drone loops through them and you win by catching it.
4. **P** reopens the draft. **Use default** restores the built-in route and keeps your draft. **Esc** leaves without activating your edits.

### Classic

Classic has unlimited energy.

| Control | Action |
|---|---|
| WASD | W follows the view into flight. A and D strafe while hovering. S moves backward. |
| Mouse | Look. Click for pointer lock, or drag |
| Space / C | Climb / descend |
| Shift + Space | Launch vertically. Steer with WASD. Release Space to transition into forward cruise, or release both keys to hover. |
| Shift | Tap for a directional burst or hold for fast cruise. A launch from hover starts with a knee lift. |
| Left click or F | Spin 360°. A second tap queues another turn. |
| R | Back to the summit |
| T | Debug panel: flight, burst, spin, camera, body, jet and suit constants |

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
