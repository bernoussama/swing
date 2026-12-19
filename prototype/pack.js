import { METAL, V, TAU, signed } from '../src/player/atelier.js'
import { plume } from './thrust.js'

const lip=1240, depth=-138

export function packJet(table){
  const origin=table.joint('spine_03')
  return plume(table.bones[table.index.spine_03],(lip-origin.y)*.001,(depth-origin.z)*.001,.038,3)
}

// Cross sections run from the exhaust lip up to the shoulder yoke. The
// forward side of the housing nests inside the existing back plate.
export function pack({put,panel}){
  function housing(rows,color,offset=0){
    panel(32,rows.length-1,(u,v,i,j)=>{
      const [y,w,d,z]=rows[j], a=u*TAU
      const p=V(offset+w*signed(Math.sin(a),.55),y,z+d*signed(Math.cos(a),.55))
      return put(p,'spine_03',color,METAL,[u,v],[0,0,29])
    },{closed:true})
  }
  housing([[1242,32,24,-118],[1255,53,37,-116],[1340,72,42,-110],
    [1406,77,41,-100],[1430,59,33,-91],[1437,48,24,-83],[1438,0,0,-83]],0x1a202a)
  housing([[1274,30,13,-140],[1290,46,16,-143],[1369,52,18,-141],
    [1419,37,14,-131],[1427,29,11,-123]],0x353c48)
  for(const side of [-1,1]){
    housing([[1294,7,8,-131],[1310,13,14,-132],[1390,14,15,-125],
      [1412,11,12,-118],[1419,6,9,-105]],0xdedfdc,side*55)
  }
  for(let y=1354;y<1400;y+=13){
    const z=-159+(y-1354)*.13
    housing([[y,24,3,z],[y+4,28,4,z],[y+7,25,2,z+1]],0x111722)
  }
  housing([[lip,0,0,depth],[lip,32,22,depth],[1245,39,27,-138],[1263,39,26,-138],
    [1279,31,19,-139]],0x101621)
  housing([[1244,37,26,-138],[1249,40,28,-138],[1253,39,27,-138]],0xa79471)
}
