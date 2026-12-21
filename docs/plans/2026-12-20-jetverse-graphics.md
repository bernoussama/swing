# Jetverse graphics settings

**Goal:** Give Jetverse the same Auto / High / Low graphics choice Swingverse already has, including the live frame-rate governor.

**Contracts used:** None owned. `CONTRACTS.md` and `evals/owner/` are still missing.

**Changes:**
1. [x] Call `graphics()` from the flight page, pass `low` / `quality` / `portions` into the city stage, size the canvas from the governor, and feed it frame times. About 40 lines in `prototype/flight.js`.
2. [x] Add Auto / High / Low on the title screen and a **G** HUD button that cycles and saves the choice. Keep `?quality=` across the production query strip. About 50 lines across HTML, launch, CSS, and README.

**How each change is checked:** Start a flight, cycle Graphics, confirm the button label and canvas size change, reload and confirm the choice stuck. Existing prototype tests still pass.

**Risks:** A Low load uses the lighter city build. Cycling in play changes resolution and effects immediately; the lighter city build itself still needs a reload, same as Swingverse.
