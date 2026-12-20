import {CatmullRomCurve3, Vector3} from 'three'
import {island} from './flight-map.js'

// Leave the antenna toward Sixth Avenue, bank uptown, then climb
// around the east side of the spire rather than crossing through it.
const midtown=[
  [1,516,-56],[5,485,-142],[60,416,-225],[190,342,-267],
  [354,305,-245],[460,314,-143],[491,355,10],[420,394,145],
  [278,430,204],[105,469,187],[16,505,116],[-10,520,44]
]

// The drone starts 60 m ahead of the summit roof, heading -Z. It dives down
// the west avenue to the river, sweeps through a low right-hand bank clear of
// the bridge cables, climbs the next avenue and loops back past the summit.
// Control points sit on circular arcs through both big turns so the path
// stays smooth at drone speed, and both inside bends are open sky: a pilot
// can cut across the bank or climb to meet it on the return.
const waterfront=[
  // Start, 60 m ahead of the summit (player sits at 94, 462.4, 294).
  [94,458,234],
  // Dive: gentle push-over, then a steep drop down the west avenue.
  [91,443,168],[64,387,102],[53,284,4],[53,132,-87],
  // River bank: 130 m radius arc, 50-80 m above the water, clear of the cables.
  [70,80,-152],[118,44,-200],[183,28,-217],[248,27,-200],[296,40,-152],[313,76,-87],
  // Climb back up the east avenue.
  [307,146,-18],[300,235,68],[300,310,150],
  // Return loop: 110 m radius U-turn past the summit and back to the start.
  [313,382,234],[298,424,289],[258,455,329],[204,471,344],[149,475,329],[109,468,289]
]
export const route=new CatmullRomCurve3((island?midtown:waterfront).map(p=>new Vector3(...p)),true)
route.arcLengthDivisions=2400

export function loop(orbs){
  const path=new CatmullRomCurve3(orbs.map(({x,y,z})=>new Vector3(x,y,z)),true)
  path.arcLengthDivisions=orbs.length*120
  return path
}
