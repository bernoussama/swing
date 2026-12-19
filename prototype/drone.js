import * as T from 'three'
import { cuttingTable } from '../src/player/atelier.js'
import { pack } from './pack.js'
import { plume } from './thrust.js'

// Cut one pack through the upstream cutting table without touching the suit:
// the table only reads the source skeleton and geometry, and finish() hands
// back the stitched pack in bind space. Turn it into a static mesh carrying
// the pack's own pigment colours.
function nacelle(rig){
  const scene=new T.Group()
  scene.add(rig.table.source.clone(false))
  const table=cuttingTable({scene})
  pack(table)
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
  const {geometry}=table.finish(material)
  const {pigment}=geometry.attributes
  const color=new T.BufferAttribute(new Float32Array(pigment.count*3),3)
  for(let i=0;i<pigment.count;i++) color.setXYZ(i,pigment.getX(i),pigment.getY(i),pigment.getZ(i))
  geometry.setAttribute('color',color)
  geometry.deleteAttribute('skinIndex')
  geometry.deleteAttribute('skinWeight')
  return new T.Mesh(geometry,material)
}

// Twin-pack drone: two copies of the pack side by side, about 2 m wide and
// 1.4 m long. Pack +Y (the shoulder yoke end) is turned onto +Z so the nose
// points down +Z for lookAt(); the exhaust lips sit at +Y=1.24, Z=-0.138 in
// pack space and trail plumes at -Z. Scaling the pack by 7 gives each pod its
// size (the pair's union is 2.02 x 0.76 x 1.39 m, centred near the origin).
export function drone(rig){
  const root=new T.Group()
  const hull=nacelle(rig)
  // Clone before attaching the first plume so a nozzle is never cloned.
  const pods=[hull,hull.clone()]
  const jets=[]
  pods.forEach((pod,i)=>{
    const side=i?1:-1
    pod.rotation.x=Math.PI/2
    pod.scale.setScalar(7)
    pod.position.set(side*.47,-.77,-1.34*7)
    root.add(pod)
    jets.push(plume(pod,1.24,-.138,.029,side))
  })
  root.name='drone'
  function update(time=0){
    time=+time||0
    for(const jet of jets) jet(time,1.4,.85)
  }
  return {root,update}
}
