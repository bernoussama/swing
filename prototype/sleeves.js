import { V, TAU, mix, smooth, signed, ribbon, METAL, CLOTH } from '../src/player/atelier.js'

// Region 29 keeps explicit vertex colour; armor.glsl reads these as pearl
// enamel, brushed graphite or bronze from their luminance and warmth.
const pearl=0xc9ccd3, pearlHi=0xd6d8dd, pearlLo=0xb8bbc3
const graphite=0x24262d, graphiteDeep=0x17181d, graphiteLo=0x2c2e36
const bronze=0x7d6038, bronzeDeep=0x5c4629

// Follow tailor.js: one cut from shoulder to palm, measured along the two
// bind segments. Offsets are millimetres from the elbow, positive toward the hand.
export function sleeve(table,side){
  const {joint,panel,put}=table
  const suffix=side>0?'_l':'_r'
  const arm='upperarm'+suffix, fore='lowerarm'+suffix, hand='hand'+suffix
  const shoulder=joint(arm), elbow=joint(fore), wrist=joint(hand)
  const up=elbow.clone().sub(shoulder), low=wrist.clone().sub(elbow)
  const a=up.length(), b=low.length()
  up.normalize()
  low.normalize()
  const across=V(side,1,0).normalize()
  const pattern=[
    [-a-63,1,1],[-a-55,32,37],[-a-40,55,59],[-a-16,67,74],
    [-a+18,70,78],[-a+50,64,72],[-a+95,58,64],[-132,60,62],
    [-96,58,61],[-65,54,55],[-37,49,50],[-18,47,47],[0,47,48],
    [18,48,49],[45,51,53],[89,51,53],[146,45,46],[198,37,40],
    [b-27,34,36],[b-9,35,34],[b+6,30,26],[b+16,19,16],[b+26,9,8]
  ]
  function sample(angle,h,lift=0){
    const i=Math.max(1,pattern.findIndex(row=>row[0]>=h))
    const start=pattern[i-1], end=pattern[i]
    const t=(h-start[0])/(end[0]-start[0])
    const axis=up.clone().lerp(low,smooth(-85,85,h)).normalize()
    const front=axis.clone().cross(across).multiplyScalar(side).normalize()
    const lateral=front.clone().cross(axis).multiplyScalar(side).normalize()
    const origin=elbow.clone().addScaledVector(h<0?up:low,h)
    const bend=smooth(-55,51,h)
    const rib=lift>0?0:1.05*Math.cos(.6*h+Math.sin(angle)*2)*smooth(-71,-31,h)*smooth(64,26,h)
    const x=signed(Math.sin(angle),.94), z=signed(Math.cos(angle),.94)
    const p=origin.addScaledVector(lateral,x*(mix(start[1],end[1],t)+lift+rib))
      .addScaledVector(front,z*(mix(start[2],end[2],t)+lift+rib))
    const w=h<b-50 ? ribbon(arm,fore,bend) : ribbon(fore,hand,smooth(b-50,b+26,h))
    return {p,w}
  }
  function strip(heights,colour,region,offset=()=>0,warp=()=>0,flag=0){
    panel(48,heights.length-1,(u,v,i,j)=>{
      const angle=TAU*(u-.5), h=heights[j]
      const {p,w}=sample(angle,h+warp(angle,v),offset(angle,v,j))
      const y=(h-heights[0])/(heights.at(-1)-heights[0])
      const uv=region===30 ? [u,(h-b)/300] : [u,y]
      const c=typeof colour==='function'?colour(angle,h,j):colour
      const f=typeof flag==='function'?flag(angle,h,j):flag
      return put(p,w,c,region===30?CLOTH:METAL,uv,[0,0,region,f])
    },{closed:true,reverse:side>0})
  }
  const rings=pattern.flatMap(([h],i)=>{
    if(!i) return [h]
    const prev=pattern[i-1][0], count=Math.ceil((h-prev)/7)
    return Array.from({length:count},(_,j)=>mix(prev,h,(j+1)/count))
  })
  // A tailored graphite knit sleeve continues underneath the armor. All trim
  // samples the same surface and takes the same weights as the fabric below it.
  strip(rings,graphite,30)
  // Cut the armhole explicitly. Burying a full ring under the knit leaves
  // jagged intersections where the two surfaces have different tessellation.
  function cap(start,end,span,lift,colour,flag=1,rim=null){
    panel(32,24,(u,v,i,j)=>{
      const x=u*2-1
      const angle=Math.PI/2+x*span*(1-.18*v)
      const h=-a+mix(start,end,v)-Math.pow(Math.abs(x),1.6)*21*v
      const edge=Math.min(i,32-i,j,24-j)
      const depth=edge===0?.15:lift*(edge===1?.84:1)
      const {p,w}=sample(angle,h,depth)
      const lip=rim&&j===22
      return put(p,w,lip?rim:colour,METAL,[u,v],[0,0,29,lip?3:flag])
    },{reverse:side>0})
  }
  cap(-54,116,1.94,3,graphiteDeep,0)
  cap(46,103,1.69,6,pearlLo,1,bronzeDeep)
  cap(20,78,1.78,8,pearl)
  cap(-47,53,1.86,10,pearlHi)
  // A fitted bicep shell spans the gap between pauldron and elbow joint.
  // The dark under-lame sits on the knit; the pearl plate tucks beneath the
  // shoulder lames and overlaps the elbow guard through a full bend.
  guard(1.0,1.34,-178,-57,4.5,graphiteLo,false,0)
  guard(1.0,1.2,-171,-62,8,pearl,false,1)
  // Leave the crook of the elbow in rib knit. The guard wraps only its
  // outside and shares the underlying bend weights all the way to the tip.
  function guard(center,span,from,to,lift,colour,trim=false,flag=1){
    panel(32,24,(u,v,i,j)=>{
      const x=2*u-1, taper=Math.pow(Math.abs(x),1.6)
      const angle=center+x*span*(1-.035*v)
      const h=mix(from,to,v)+taper*mix(16,-12,v)
      const edge=Math.min(i,32-i,j,24-j)
      const depth=edge===0?.6:lift*(edge===1?.78:1)
      const {p,w}=sample(angle,h,depth)
      const lip=trim&&j===21
      return put(p,w,lip?bronze:colour,METAL,[u,v],[0,0,29,lip?3:flag])
    },{reverse:side>0})
  }
  guard(2.38,1.44,-64,51,5,graphite,false,0)
  guard(2.38,1.26,-51,37,9,pearl,true,1)
  // Alternate pearl shells and recessed graphite along the forearm. The dark
  // channel between them is the graphite strip underneath, not a seam line.
  const sweep=angle=>-12*Math.cos(2*angle)
  strip([44,47,55,79,111,146,179,202,b-33,b-24],graphiteDeep,29,
    (_,v,j)=>j===0||j===9?.6:4,sweep,0)
  const bands=[
    [147,b-19,pearlLo,11,false],
    [98,177,pearl,9,false],
    [40,126,pearlHi,11,true],
  ]
  for(const angle of [.48,.48+Math.PI]){
    for(const [from,to,colour,lift,trim] of bands) guard(angle,1.55,from,to,lift,colour,trim,1)
  }
  // Dark lozenge inlays sit in the outer forearm lames with a single bronze
  // leaf tucked in each. They follow the same curved surface and weights.
  for(const angle of [.22,.22+Math.PI]){
    guard(angle+.06,.23,61,113,12.6,graphiteDeep,false,0)
    guard(angle+.05,.095,72,98,13.4,bronzeDeep,false,3)
  }
  // The inner lip tucks under the glove instead of ending in a rigid ring.
  // A pearl cuff and raised bronze rail step down into the graphite wrist seal.
  const edge=angle=>4*Math.sin(angle)-3*Math.cos(angle)
  const cuff=[pearl,pearlLo,pearl,pearlLo,pearlLo,graphite,graphiteDeep,graphiteDeep,graphiteDeep]
  strip([b-26,b-24,b-20,b-13,b-10,b-5,b+1,b+8,b+15],
    (_a,_h,j)=>cuff[j],29,
    (_,v,j)=>[.4,2.7,3.4,3.1,2.8,2.1,1.2,.4,-2][j],edge,
    (_a,_h,j)=>j<5?1:0)
  strip([b-21,b-20,b-18,b-17],bronzeDeep,29,()=>3.8,edge,3)
  strip([b-9,b-7,b-5],graphiteDeep,29,()=>2.9,edge,0)
}
