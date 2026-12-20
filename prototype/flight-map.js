import * as sunset from '../src/game/routes/course.js'
import * as manhattan from '../src/game/routes/manhattan.js'

// Keep flight links independent of Swing's saved city. Unqualified links
// and existing local course drafts still belong to Sunset City.
export const island=new URLSearchParams(globalThis.location?.search).get('map')==='manhattan'
export const course=island?manhattan:sunset
