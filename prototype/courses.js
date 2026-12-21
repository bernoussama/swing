// The checkpoint courses, shared by the game and the leaderboard Worker, so
// nothing here may import three or read the page.
import * as summit from '../src/game/routes/course.js'
import * as manhattan from '../src/game/routes/manhattan.js'

// Gate centres also locate the openings works.js builds. Axis is the direction of travel.
export const crossing=[53,9,-80,9,'z']
export const tunnel=[[112,7,-166,6,'x'],[151,1,-181,5,'x'],[190,6,-166,6,'x']]
export const gantry=[305,5,-173,8,'x']
export const entrance=[374,5,-173,7,'x']
export const exit=[420,5,-173,6,'x']

const waterfront={...summit,
  rings:[summit.rings[0],crossing,[74,5,-173,15],...tunnel,[225,5,-173,12],
    gantry,entrance,exit,[463,7,-127,14],...summit.rings.slice(4)],
  legs:[{name:'The Drop',end:1},{name:'Waterfront',end:2},{name:'The Tunnel',end:6},{name:'Power Station',end:10},
    ...summit.legs.slice(2).map(({name,end})=>({name,end:end+7}))]}
export const courses={sunset:waterfront,manhattan}

// The server's floors for a genuine run, made as Swingverse makes its own:
// far beyond the suit, which momentum.js caps at MAX_SPEED.
export const topSpeed=300, pace=250
// Change this when a course or the flight model changes enough that old
// times can't be compared. Every board then starts empty.
const edition=1

// One leaderboard for each city and difficulty, in the shape worker/race.js reads.
export function board(city,level){
  const {rings,start,margin,title}=courses[city]
  let [x,,z,r]=[start.x,start.y,start.z,start.r]
  const gaps=rings.map(ring=>{
    const gap=Math.max(0,Math.hypot(ring[0]-x,ring[2]-z)-ring[3]-r-2*margin);
    [x,,z,r]=ring
    return gap
  })
  return {version:`jet-${city}-${level.toLowerCase()}-${edition}`,physics:String(edition),title,rings,
    fastest:gaps.map(gap=>Math.floor(100*gap/topSpeed)),
    fastestRun:Math.floor(100*gaps.reduce((a,b)=>a+b,0)/pace)}
}
