// What worker/race.js reads from its courses.js, for Jetverse's own boards.
// vite.config.js puts this file in its place, so the leaderboard itself is
// Swingverse's, unchanged.
import {board,courses as cityCourses} from '../courses.js'

const levels=['Medium','Easy','Hard']
const boards=Object.keys(cityCourses).flatMap(city=>levels.map(level=>({...board(city,level),city})))
export const courses=new Map(boards.map(b=>[b.version,b]))
export const cities=new Map(Object.keys(cityCourses).map(city=>[city,boards.find(b=>b.city===city)]))
export const cityOf=course=>course.city
export const loop=boards[0]
const family=route=>String(route).replace(/-\d.*$/,'')
export const kin=route=>[...courses.keys()].find(k=>family(k)===family(route))??loop.version
export const courseOf=async(db,route)=>courses.get(route)??null
