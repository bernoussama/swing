import { V, mix, signed, smooth, METAL } from '../src/player/atelier.js'

// Horizontal sections of the liner, in millimetres. Every overlay follows the
// same slim last. Angles run from 0 at the brow, through 90 at the left ear, to
// 180 at the back of the crown.
const sections=[
  [1463,11,24,106],[1472,38,56,96],[1492,57,82,79],[1527,74,101,65],
  [1560,83,109,56],[1600,87,111,50],[1634,87,108,45],[1665,79,100,44],
  [1689,63,82,43],[1707,39,52,43],[1716,12,16,43],[1717,0,0,43]
]
const pearl=0xdde3e6, pearlCool=0xd1dade, pearlSide=0xd8e0e4, pearlRear=0xd2dbe0
const titanium=0xa9b5bd, titaniumDark=0x7c8891, graphite=0x20242b
const carbon=0x11141a, visor=0x06090f, eye=0xe6fbff, slot=0x0e1218

function surface(degrees,y,lift){
  const i=sections.findIndex(row=>row[0]>=y)
  const a=sections[Math.max(0,i-1)], b=sections[i]
  const t=i?(y-a[0])/(b[0]-a[0]):0
  const angle=degrees*Math.PI/180
  const radius=k=>mix(a[k],b[k],t)
  return V((radius(1)+lift)*signed(Math.sin(angle),.87),y,
    radius(3)+(radius(2)+lift)*signed(Math.cos(angle),.87))
}

export function helmet({put,panel,ellipsoid}){
  // Graphite liner. It closes the helmet and shows through the segmentation.
  panel(64,sections.length-1,(u,v,i,j)=>
    put(surface(360*u,sections[j][0],0),'head',carbon,METAL,[u,v],[0,0,29]),{closed:true})

  // A bevelled shell: u/v span the panel, the boundary cell folds down to the liner.
  function shell(cols,rows,at,colour,lift,{bevel=1.8,reverse=false}={}){
    panel(cols,rows,(u,v,i,j)=>{
      const edge=i===0||i===cols||j===0||j===rows
      const [deg,y]=at(u,v)
      const p=surface(deg,y,lift-(edge?bevel:0))
      return put(p,'head',colour,METAL,[u,v],[0,0,29])
    },{reverse})
  }

  // Rows run from one edge of a plate to the other as [deg,y,deg,y]. Mirroring
  // the left-hand plates flips their winding.
  function plate(colour,rows,lift,{cols=24,sub=3,bevel=2,side=0}={}){
    const span=rows.length-1,total=span*sub
    panel(cols,total,(u,v,i,j)=>{
      const k=Math.min(span-1,Math.floor(v*span)),f=v*span-k
      const at=n=>mix(rows[k][n],rows[k+1][n],f)
      const edge=i===0||i===cols||j===0||j===total
      const p=surface(side*mix(at(0),at(2),u),mix(at(1),at(3),u),lift-(edge?bevel:0))
      return put(p,'head',colour,METAL,[u,v],[0,0,29])
    },{reverse:side<0})
  }

  // Dark wraparound face shield. Its edges hide under the brow crest, cheeks
  // and chin guard, leaving one continuous graphite visor between them.
  panel(36,12,(u,v,i,j)=>{
    const x=u*2-1,a=Math.abs(x),deg=x*66
    const y=mix(1538+27*smooth(0,1,a),1610+8*smooth(0,1,a),v)
    const edge=i===0||i===36||j===0||j===12
    return put(surface(deg,y,5.2-(edge?1.3:0)),'head',visor,METAL,[u,v],[0,0,32])
  })

  // Cool-white eye slits, tapered at the nose and swept up toward the temples.
  // tex.y runs across each slit so the shader can keep the core white.
  for(const s of [-1,1]){
    const cols=12,rows=4
    panel(cols,rows,(u,v,i,j)=>{
      const t=u
      const centre=1576+22.5*t+1.2*Math.sin(Math.PI*t)
      const half=.8+1.9*smooth(0,.32,t)-.55*smooth(.8,1,t)
      const edge=i===0||i===cols||j===0||j===rows
      const p=surface(s*mix(10.5,52.5,t),centre+(v*2-1)*half,6.5-(edge?.22:0))
      return put(p,'head',eye,METAL,[t,v],[0,0,33])
    },{reverse:s<0})
  }

  // Pearlescent brow crest with a downward V and a recessed graphite keystone.
  shell(24,8,(u,v)=>{
    const x=u*2-1,a=Math.abs(x)
    return [x*mix(21,17.5,v),mix(1596+16*Math.pow(a,1.08),1646+1.5*a,v)]
  },pearl,9.5,{bevel:2})
  shell(12,4,(u,v)=>{
    const x=u*2-1
    return [x*mix(.7,8.2,v),mix(1605.5,1627,v)]
  },graphite,10.25,{bevel:1})

  // Central pearl crown ridge, flanked by segmented graphite ribs.
  const crownY0=1634,crownY1=1716
  const crownHalf=v=>mix(19.2,12.4,smooth(0,.92,v))
  shell(20,12,(u,v)=>{
    const x=u*2-1
    return [x*crownHalf(v),mix(crownY0,crownY1,v)]
  },pearl,8.9,{bevel:1.7})

  for(const s of [-1,1]){
    for(const [y0,y1] of [[1616,1662],[1666,1715]]){
      shell(4,5,(u,v)=>{
        const y=mix(y0,y1,v)
        const t=Math.min(1,Math.max(0,(y-crownY0)/(crownY1-crownY0)))
        const centre=crownHalf(t)+mix(3.5,3.25,t),half=mix(1.75,1.45,t)
        return [s*(centre+(u*2-1)*half),y]
      },graphite,8.0,{bevel:.6,reverse:s<0})
    }
  }

  // Crown side plates sweep back from the brow seam to the rear seam.
  const sideCrown=[[27,1614,95,1624],[25.5,1634,98,1643],[24,1658,100,1666],
    [22,1682,102,1688],[20,1700,103,1704],[18.5,1712,103,1714],[18,1716,102,1716]]
  // Rear crown is split into two pearl bands and leaves a channel for the spine.
  const rearLower=[[100,1624,176,1642],[101,1646,176,1658],[102,1668,176,1676]]
  const rearUpper=[[103,1672,176,1680],[104,1694,176,1700],[105,1710,176,1713],[105,1716,176,1716]]
  // Cooler titanium occipital band, tucked below the rear crown.
  const occiput=[[97,1552,176,1548],[98,1570,176,1568],[99,1594,176,1598],[100,1620,176,1637]]

  for(const s of [-1,1]){
    plate(pearlSide,sideCrown,8.3,{cols:24,sub:2,bevel:2,side:s})
    plate(pearlRear,rearLower,8.3,{cols:24,sub:2,bevel:2,side:s})
    plate(pearlSide,rearUpper,8.3,{cols:24,sub:2,bevel:2,side:s})
    plate(titanium,occiput,7.4,{cols:24,sub:2,bevel:1.7,side:s})
    // Swept heat vents across the rear crown band and titanium nape.
    plate(slot,[[134,1652,164,1660],[134,1654.6,164,1662.6]],8.85,{cols:12,sub:1,bevel:.3,side:s})
    plate(slot,[[114,1572,150,1580],[114,1575,150,1583]],8.05,{cols:14,sub:1,bevel:.3,side:s})
    plate(slot,[[116,1588,148,1595],[116,1591,148,1598]],8.05,{cols:14,sub:1,bevel:.3,side:s})

    // Cheek plate in front of the ear recess.
    plate(pearl,[[54,1542,76,1538],[55,1558,78,1554],[57,1578,80,1578],[59,1600,81,1608]],
      8,{cols:22,sub:3,bevel:1.2,side:s})
    // Titanium edge rolled along the cheek's leading edge.
    plate(titanium,[[54.5,1550,59.5,1548],[55.5,1568,60.5,1566],[56.5,1584,61.5,1582],[58.5,1602,63,1608]],
      8.8,{cols:8,sub:2,bevel:.7,side:s})
    // Three swept intake lines ahead of the ear hub.
    for(const [y,rise] of [[1558,5],[1569,5.5],[1580,6]]){
      plate(slot,[[62.5,y,75.5,y+rise],[62.5,y+2.5,75.5,y+rise+2.5]],
        8.75,{cols:10,sub:1,bevel:.35,side:s})
    }

    // Graphite ear housing bridges the gap between cheek and occiput plates.
    plate(graphite,[[81,1550,101,1552],[81,1570,102,1572],[80,1590,102,1592],[80,1610,101,1612]],
      3.6,{cols:16,sub:2,bevel:1.4,side:s})
    // Machined concentric ear hub.
    const hub=[85.2,1580,48]
    for(const [radii,colour,n,m] of [
      [[4.6,27,21.5],titaniumDark,26,10],
      [[5.4,22,17.5],graphite,20,8],
      [[6.6,16.5,13],pearlCool,18,8],
      [[7.6,6.8,5.4],graphite,14,6],
      [[8,3.2,2.6],titanium,12,4]
    ]) ellipsoid([s*hub[0],hub[1],hub[2]],radii,'head',colour,METAL,{n,m,extra:[0,0,29]})

    // Titanium jaw band under the cheek. Its edge stays below the cheek bevel
    // so the overlapping cheek reads as one clean layer.
    plate(titanium,[[64,1478,97,1489],[48,1492,94,1500],[38,1512,92,1518],[35,1532,91,1538],[35,1548,90,1552]],
      5.8,{cols:24,sub:2,bevel:1.6,side:s})
    // Graphite jaw hinge below the ear recess.
    plate(graphite,[[82,1504,103,1510],[81,1518,104,1524],[83,1534,102,1538]],
      8.2,{cols:16,sub:2,bevel:1.3,side:s})
  }

  // Segmented graphite spine down the back of the occiput and crown.
  shell(4,5,(u,v)=>[180+(u*2-1)*3.3,mix(1554,1622,v)],graphite,7.3,{bevel:.6})
  shell(4,6,(u,v)=>[180+(u*2-1)*3.3,mix(1628,1715,v)],graphite,7.5,{bevel:.6})

  // Pearl mouth bar over a separate chin plate; the 4-7 mm break exposes
  // the graphite liner as an engineered jaw line.
  shell(28,6,(u,v)=>{
    const x=u*2-1,a=Math.abs(x)
    return [x*mix(38,50,smooth(0,.9,v)),mix(1529+6*a,1564+10*a,v)]
  },pearl,9.8,{bevel:1.8})
  shell(26,7,(u,v)=>{
    const x=u*2-1,a=Math.abs(x)
    return [x*mix(24,41,smooth(0,.82,v)),mix(1474+26*Math.pow(a,1.15),1524+4*a,v)]
  },pearl,9.5,{bevel:1.8})
  // Graphite mouth vent and a titanium chin keystone.
  shell(20,2,(u,v)=>{
    const x=u*2-1,a=Math.abs(x)
    return [x*17.5,mix(1539+4*a,1545.5+4*a,v)]
  },slot,10.6,{bevel:.5})
  shell(10,4,(u,v)=>{
    const x=u*2-1
    return [x*mix(7,11.5,v),mix(1482,1514,v)]
  },titanium,10.5,{bevel:.8})

  // Pearl crown cap closes the last millimetre above the converging plates.
  ellipsoid([0,1716,40.2],[17,3,19.2],'head',pearl,METAL,{n:24,m:8,extra:[0,0,29]})
}
