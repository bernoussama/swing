// Adapted from Swingverse src/player/shoes.js at 8ccc19f. The footprint,
// rocker, tread and triangle sampling stay in the same pattern coordinates.
import { V, PI, sin, cos, abs, min, max, mix, signed, smooth, ribbon,
  LEATHER, INK, METAL } from '../src/player/atelier.js'


// The last is measured from the floor, with the ankle 96 mm above it.
// Half a circuit from back to front. Keep more stations at the toe break.
const footprint = [
  [0,-66], [18,-63], [34,-50], [43,-36], [47,-14], [46,12],
  [45,38], [46,63], [49,88], [54,113], [56,139], [56,161],
  [54,173], [45,194], [32,206], [18,214], [0,218],
]
// Region 29 keeps explicit vertex colour; armor.glsl reads these as pearl
// enamel, brushed graphite or bronze from their luminance and warmth.
const soleDeep=0x121318, sole=0x1a1b21, soleMid=0x25272e
const graphite=0x24262d, graphiteDeep=0x17181d, graphiteLo=0x2e3038
const pearl=0xc9ccd3, pearlHi=0xd6d8dd, pearlLo=0xb8bbc3, pearlDull=0x999da6
const bronze=0x7d6038, bronzeDeep=0x5c4629

export function boot({joint,put,panel},side) {
  const suffix=side>0?'_l':'_r'
  const foot='foot'+suffix, toe='ball'+suffix, shin='lowerleg'+suffix
  const ankle = joint(foot)
  const at = (x,h,z) => V(ankle.x+side*x,ankle.y+h-96,ankle.z+z)
  function weight(p) {
    const z = p.z-ankle.z, h = p.y-ankle.y
    if(z>92) return ribbon(foot,toe,smooth(92,163,z))
    return ribbon(foot,shin,smooth(-21,69,h))
  }
  const skin = (p,col,group=LEATHER,uv,normal,flag=0) => put(p,weight(p),col,group,uv,[0,0,29,flag],normal)
  function loft(rows,point) {
    panel(32,rows,(u,v,i,j) => point(i-16,j,[u,v]),{closed:true,reverse:side>0})
  }
  function section(i) {
    const [w,z] = footprint[abs(i)]
    const medial = min(i,0)
    const x = Math.sign(i)*(w-5*smooth(-8,-5,medial)*smooth(-3,-6,medial))
    // Slightly longer big toe and a hollow inside the arch.
    return [x-7*smooth(48,200,z),z-3*smooth(11,14,i)*smooth(16,14,i)]
  }
  const rocker = z => 18*max(0,(z-173)/45)**2 + 11*max(0,(-49-z)/17)**2
  const rubber = [
    [0,.935,soleDeep], [3,.995,soleDeep], [6,1,sole],
    [7,.992,soleDeep], [9,.986,bronzeDeep], [10,1,soleMid],
    [13,1.005,graphite], [23,1,graphiteLo], [25,.99,graphiteDeep],
    [26,.96,graphiteDeep], [25,.84,soleDeep],
  ]
  function rim(i,j) {
    const [x,z] = section(i), [h,k] = rubber[j]
    const bevel = h>0 ? 0 : smooth(16,12,abs(i))*1.5
    const arch = smooth(15,60,z)*smooth(108,60,z)
    // The contact faces roll about the same heel and toe as the stride.
    // Blend into a rounded edge as the rubber turns up the side wall.
    const slope = max(0,(z-173)*.4,(-50-z)*.69)
    const y = h+mix(slope,rocker(z)*(1-h*.009),smooth(0,12,h))+arch*(i<0?5:2.2)
    const edge = 70+(z-70)*(.75+.25*k)
    return at(x*k-Math.sign(i)*bevel,y,mix(z,edge,smooth(0,4,j)))
  }
  loft(rubber.length-1,(i,j,uv) => skin(rim(i,j),rubber[j][2],LEATHER,uv))
  panel(2,16,(u,v,i,j) => {
    const p = rim(-j,0).lerp(rim(j,0),u)
    p.y += i===1 ? 4 : 0
    return skin(p,soleDeep,LEATHER,[u,v])
  },{reverse:side<0})

  // Herringbone pads taper at the toe and break around a dark flex groove.
  // The arch recess stays visible on the kick back.
  function tread(x,t,raise) {
    const j = Math.floor(t)
    const across = row => rim(-row,0).lerp(rim(row,0),.5+.5*x)
    const p = across(j).lerp(across(j+1),t-j)
    p.y += raise
    return p
  }
  for(const sign of [-1,1]) {
    const bars = [
      [1.35,.64,-.47], [2.14,.59,-.35], [2.97,.53,-.36],
      [3.68,.49,-.4], [4.34,.52,-.38], [5.02,.44,-.38],
      [5.67,.48,-.38], [6.34,.42,-.36], [7.2,.6,.37],
      [7.98,.52,.41], [8.72,.48,.43], [9.49,.49,.42],
      [10.17,.52,.43], [10.91,.55,.4], [11.7,.68,.4],
      [12.57,.72,.45], [13.48,.81,.5], [14.5,.9,.5],
    ]
    for(const [i,[start,span,sweep]] of bars.entries()) {
      const peak = (i>=8 ? .13 : -.13)+.08*sin(i*.66)
      const c = i===5||i===8?soleMid:i===6||i===7?soleDeep:sole
      const rows = [[-.04,2.2],[0,.12],[span,0],[span+.04,2.2]]
      panel(3,3,(u,v,k,j)=>{
        const s = mix(peak+sign*.038,sign*.95,u)
        const [d,y] = rows[j]
        const t = start+sweep*u+d
        return skin(tread(s,t,y),j===0||j===3?soleDeep:c,LEATHER,[u,v])
      },{reverse:side!==sign})
    }
  }

  // Use short tapered strokes over the seam allowance. Follow the grain of
  // the panels and the stitch curves rather than drawing in screen space.
  function trim(sample,count,width,col,dash=false,group=INK,bind=weight) {
    const line = Array.from({length:count+1},(_,j)=>sample(j/count))
    const mark = (u,j) => {
      const [p,n] = line[j]
      const w = typeof width==='function'?width(j/count):width
      const span = line[min(j+1,count)][0].clone().sub(line[max(j-1,0)][0])
      const q = p.clone().addScaledVector(span.cross(n).normalize(),(u-.5)*w)
      return put(q,typeof bind==='function'?bind(q):bind,col,group,[u,j/count],undefined,n)
    }
    if(dash) {
      for(let k=0;k<count;k+=2) panel(1,1,(u,v,i,j)=>mark(u,k+j))
    } else panel(1,count,(u,v,i,j)=>mark(u,j))
  }
  for(const sign of [-1,1]) {
    function welt(t,lift=.56) {
      const i = min(15,Math.floor(t))
      const a = rim(i*sign,7), b = rim((i+1)*sign,7)
      const n = b.clone().sub(a).cross(V(0,1,0)).normalize().multiplyScalar(-sign*side)
      const p = a.lerp(b,t-i).addScaledVector(n,lift)
      p.y -= 2.4
      return [p,n]
    }
    trim(u=>welt(16*u),64,1.65,pearlDull,true)
    trim(u=>welt(6+u*3,1.2),16,u=>1.9*(1-u),graphiteDeep)
    trim(u=>welt(13+u*2.55,1.5),12,u=>2.6*sin(u*PI),bronzeDeep)
  }

  // The first courses turn underneath the toe box. Subsequent rings close
  // in quickly over the instep and flare again at the padded collar.
  const courses = [
    [24,-61,212,44], [34,-60,210,45], [45,-60,206,46],
    [55,-60,192,45], [64,-59,161,44], [71,-58,125,43],
    [80,-57,102,44], [90,-56,84,45], [102,-55,71,46],
    [114,-55,63,46], [129,-56,59,45], [144,-60,54,44],
    [163,-65,50,44], [184,-73,47,46], [206,-78,45,49],
    [230,-81,43,51], [254,-83,42,53], [269,-83,42,54],
    [273,-80,40,51], [260,-69,33,42], [239,-60,31,39],
  ]
  function last(i,j) {
    const a = i*PI/16
    const [h,back,front,r] = courses[j]
    const [x0,z0] = section(i)
    const toeShape = smooth(24,63,h)
    const x = mix(x0*.918,r*signed(sin(a),.87)-3*smooth(11,16,abs(i)),toeShape)
    const z = mix(mix(back,front,(z0+66)/284),mix(back,front,.5-.5*signed(cos(a),.91)),toeShape)
    const ankleDip = smooth(94,155,h)*(-11*cos(a)-5*cos(2*a)+side*2*sin(a))
    const toeLift = rocker(z0)*.75*(1-toeShape)
    const rise = smooth(161,267,h)
    return at(x-14*rise,h+ankleDip+toeLift-44*rise*max(0,-cos(a))**4,z)
  }
  const rows = courses.map((_,j)=>Array.from({length:33},(_,i)=>last(i-16,j)))
  const normal = rows.map((row,j)=>row.map((p,i)=>{
    const u = row[i===32?1:i+1].clone().sub(row[i===0?31:i-1])
    const v = rows[min(j+1,rows.length-1)][i].clone().sub(rows[max(j-1,0)][i])
    return v.cross(u).normalize().multiplyScalar(side)
  }))
  loft(1,(i,j,uv) => skin(j?rows[0][i+16]:rim(i,10),graphiteDeep,LEATHER,uv))
  // Pearl toe rim, graphite flex joint, and a dark inner collar under the greave.
  loft(courses.length-1,(i,j,uv) => skin(rows[j][i+16],
    j>18?graphiteDeep:j<3?pearlLo:graphite,LEATHER,uv,normal[j][i+16],j<3?1:0))

  // Pattern coordinates run along the seam rings of the upper. Interpolate
  // on the actual triangles so inlaid lines stay flush over the flex zone.
  function cloth(s,t,lift,withNormal=false) {
    const i = min(31,Math.floor(s+16)), j = Math.floor(t)
    const u = s+16-i, v = t-j
    function sample(grid) {
      const a=grid[j], b=grid[j+1]
      if(u+v<=1) return a[i].clone().multiplyScalar(1-u-v).addScaledVector(a[i+1],u).addScaledVector(b[i],v)
      return b[i+1].clone().multiplyScalar(u+v-1).addScaledVector(a[i+1],1-v).addScaledVector(b[i],1-u)
    }
    const n = sample(normal).normalize()
    const p = sample(rows).addScaledVector(n,lift)
    return withNormal ? [p,n] : p
  }
  function seam(sign,points,lift,width,col,dash=false) {
    const m = points.length-1
    const n = 2*Math.ceil(points.slice(1).reduce((sum,[s,t],i)=>
      sum+Math.hypot((s-points[i][0])*1.8,t-points[i][1]),0))
    trim(u=>{
      const j = min(m-1,Math.floor(u*m)), v = u*m-j
      const [s,t] = points[j], [end,h] = points[j+1]
      return cloth(mix(s,end,v)*sign,mix(t,h,v),lift,true)
    },n,width,col,dash)
  }
  function inlay(sign,j0,cuts,cols,lift,col,flag=0) {
    panel(cols,cuts.length-1,(u,v,i,j)=>{
      const [a,b] = cuts[j]
      const s = mix(a,b,u)*sign
      const [p,n] = cloth(s,j0+j,lift,true)
      return skin(p,col,LEATHER,[u,v],n,flag)
    },{reverse:sign===side})
    if(lift>2) {
      for(const end of [0,1]) {
        if(cuts.every(pair=>pair[end]===16*end)) continue
        panel(1,cuts.length-1,(u,v,i,j)=>{
          const p = cloth(sign*cuts[j][end],j0+j,lift*u)
          return skin(p,graphiteDeep,LEATHER,[u,v])
        },{reverse:(sign===side)===(end===0)})
      }
    }
  }

  // Pearl toe cap, midfoot shell and flared greaves sit on a graphite upper.
  // The dark ankle insert and heel flex panel are the exposed joints.
  for(const sign of [-1,1]){
    inlay(sign,0,[[10,16],[10.3,16],[10.6,16],[11.7,16],[13.6,16]],12,2.8,pearlHi,1)
    inlay(sign,0,[[0,7],[0,7.4],[0,7.6],[0,8.1],[0,8.7],[0,9.3],[0,9.5],
      [0,8.7],[0,8],[0,7],[0,5.8],[0,4.8]],14,3,graphite,0)
    inlay(sign,1,[[5,9.2],[6,9.5],[6.8,10],[7.8,10.6],[8.4,11],[9.2,11.2],
      [9,10.5],[8.4,9]],7,4,pearlLo,1)
    inlay(sign,8,[[7,10],[5,12],[4,13],[3,14],[2,14.6],[1,14],[.5,13.2],
      [.5,12.9],[.5,12.5],[1,12.2],[3,10.8]],18,3.6,pearl,1)
    inlay(sign,10,[[5,7],[4,9],[3,10],[2,10.8],[1.5,11],[1,11],[1,10.5],[2,9]],12,5,graphiteDeep,2)
    seam(sign,[[10,0],[10.6,2],[11.7,3],[13.6,4],[16,4]],3.1,2,graphiteDeep)
    seam(sign,[[3,10],[7,9],[10,8],[13,7]],5.2,2.6,graphiteDeep)
    seam(sign,[[7,8],[12,9],[14.6,12],[12.9,15],[12.2,17],[10.8,18]],4.1,2.2,bronze)
    seam(sign,[[4,11],[7,11.8],[10.8,14],[11.2,16],[10,17]],5.6,1.8,bronzeDeep)
    seam(sign,[[2,10.3],[5.3,10.3],[9,12.1],[10.6,14.1],[10.6,16.8]],5.8,3.6,graphiteDeep)
    seam(sign,[[2,10.5],[5.3,10.5],[9,12.3],[10.4,14.1],[10.4,16.8]],6,1.6,pearlHi)
    seam(sign,[[1,15.9],[4.2,16.7],[7.9,16.8],[10,16.5]],5.3,1.8,bronzeDeep)
    seam(sign,[[0,5.2],[3,5.2],[5.7,4],[7.1,2.2],[8.8,1.6]],4.5,2.5,graphiteDeep)
    seam(sign,[[0,5.38],[3,5.38],[5.7,4.18],[7.1,2.4],[8.8,1.8]],4.5,1.4,bronze)
    seam(sign,[[10.9,.4],[11.3,1.9],[12,2.75],[13.7,3.6],[16,3.6]],3.5,1.35,pearlDull,true)
    seam(sign,[[1,1],[5,1],[7,2.2],[8.6,4.4]],4.2,1.1,pearlLo,true)
  }
  // Pearl lames bridge the instep over graphite grooves. Each has a turned-under lip.
  for(let j=0;j<6;j++){
    const start=4+j*1.19
    const width=3.2-.16*j
    panel(30,5,(u,v,i,k)=>{
      const x=2*u-1
      const h=start+[0,.09,.3,1.08,1.25,1.3][k]+.43*abs(x)
      const [p,n]=cloth(x>0?x*width-16:16+x*width,h,[.6,3,4,4,3,.5][k],true)
      return skin(p,[graphiteDeep,pearlLo,pearl,pearlHi,pearl,graphiteDeep][k],METAL,[u,v],n,
        k===0||k===5?0:1)
    })
  }
  // The shin flexes over a ribbed graphite tongue bordered by dark rails and bronze piping.
  for(const sign of [-1,1]){
    seam(sign,[[16,11.1],[14.3,11.85],[13.35,13.7],[12.35,17.7]],5,5.5,graphiteDeep)
    seam(sign,[[16,11.1],[14.3,11.85],[13.35,13.7],[12.35,17.7]],5.4,1.4,bronze)
  }
  for(let j=0;j<6;j++){
    for(const sign of [-1,1]){
      const t=12+j*.79
      seam(sign,[[16,t],[14.5,t+.13],[13.1,t+.39]],1.3,3.4,graphiteLo)
    }
  }
}
