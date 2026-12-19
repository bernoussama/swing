import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { cuttingTable, V, TAU, METAL, CLOTH, ribbon, smooth, signed, mix } from '../src/player/atelier.js'
import { helmet } from './helmet.js'
import { pack } from './pack.js'
import { sleeve } from './sleeves.js'
import { boot as tailorBoot } from './boots.js'
import { cavities } from '../src/player/occlusion.js'
import { layers, depth } from '../src/player/layers.js'
import { plume } from './thrust.js'
import body from './body.glb?url'
import atlas from './armor.png'
import back from './armor-back.png'
import surfacePaint from './armor.glsl?raw'

// Shared palette. Every hard plate passes its own colour on region 29; the
// fourth brush lane only selects pattern in armor.glsl.
const graphite=0x1d1f25
const pearl=0xd9dce3, pearlShade=0xc7ccd6, pearlDeep=0xb6bcc8
const gunmetal=0x23272f, gunmetalDark=0x14171d, gunmetalLite=0x2b303a
const bronze=0xb68c54, ink=0x121418
const CHEST=22, FABRIC=23
const PLATE=1, BRUSHED=2, BRONZE=3, ABDOMEN=4, FLANK=5, BACKPLATE=6
const LENS=1

// shared: the city stage's uniforms (sun, shadows, night) when the suit flies in the game's scene.
function paint(texture,reverse,shared){
  const uniforms={
    sun:V(-.55,.65,.56).normalize(), paint:1, wind:0, night:0, lit:1, time:0,
    flow:V(), curlLag:V(), recognition:V(), motion:new T.Vector4(), look:new T.Vector4(),
    damp:new T.Vector2(-1e4,0)
  }
  const material=layers({...Object.fromEntries(Object.entries(uniforms).map(([k,value])=>[k,{value}])),...shared})
  material.uniforms.armor={value:texture}
  material.uniforms.armorBack={value:reverse}
  // Alone, the viewer has no city compositor: opaque alpha. In the city, alpha 0 marks the actor as upstream does.
  material.fragmentShader=material.fragmentShader
    .replace('void main(){',surfacePaint+'\nvoid main(){')
    .replace('vec3 dye=swatch.rgb;', 'int panelID=int(polish.x+.5); vec3 dye=suitDye(panelID);')
    .replace('bool cloth=kind==PRINT', 'bool cloth=panelID==22||panelID==23||panelID==27||panelID==28||panelID==30||kind==PRINT')
    .replace('bool metal=kind==METAL;', 'bool metal=kind==METAL && panelID!=32 && panelID!=22;')
    // The close studio camera resolves the highlight over a much larger area.
    .replace('if(metal){','if(metal){ vec3 undercoat=c;')
    .replace('ss(.74,.83,edge);','ss(.74,.83,edge); c=mix(undercoat,c,.38);')
    .replace('gl_FragColor=vec4(max(c,vec3(.005)),0.);',
      'gl_FragColor=vec4(finishSuit(panelID,c,N,V,edge),'+(shared?'0.':'1.')+');')
  return material
}

function undersuit(table){
  const {source,put,tri,vertex,bones}=table
  const {skinWeight,skinIndex,normal}=source.geometry.attributes
  const palms=['_r','_l'].map(side=>{
    const wrist=table.joint('hand'+side)
    const along=table.joint('middle_01'+side).sub(wrist).normalize()
    const across=table.joint('index_01'+side).sub(table.joint('pinky_01'+side)).normalize()
    const palm=along.clone().cross(across).normalize().multiplyScalar(side==='_l'?1:-1)
    across.crossVectors(palm,along).multiplyScalar(side==='_l'?1:-1)
    // Express distance along each digit in joint intervals, so the flex
    // lines stay on the actual creases even on the much shorter pinky.
    const digits=new Map()
    for(const digit of ['index','middle','ring','pinky','thumb']){
      const points=[1,2,3].map(i=>table.joint(digit+'_0'+i+side))
      points.forEach((start,i)=>{
        const axis=i===2?start.clone().sub(points[1]):points[i+1].clone().sub(start)
        axis.divideScalar(axis.lengthSq())
        digits.set(digit+'_0'+(i+1)+side,p=>i+p.clone().sub(start).dot(axis))
      })
    }
    return (p,n,name)=>{
      const local=p.clone().sub(wrist)
      return {uv:[local.dot(across),local.dot(along)],depth:local.dot(palm),
        joint:digits.get(name)?.(p)??-.35,facing:n.dot(palm)}
    }
  })
  const ids=[]
  for(let i=0;i<skinWeight.count;i++){
    const p=vertex(i)
    const name=bones[skinIndex.getX(i)].name
    if(name.startsWith('upperarm')||name.startsWith('shoulder')) continue
    const cuff=name.startsWith('lowerarm')
    if(cuff && p.distanceTo(table.joint('hand'+name.slice(-2)))>88) continue
    if(name==='head'||p.y>1470||p.y<191) continue
    // Carry the weighted leggings past the jacket hem, including the full
    // triangle rows that flex with the hips. Taper the overlap under the ribs.
    if(p.y>1090 && p.y<1400 && Math.abs(p.x)<142) continue
    const weights=[]
    for(let j=0;j<4;j++) weights.push(skinIndex.getComponent(i,j),skinWeight.getComponent(i,j))
    const hand=cuff||/hand|index|middle|pinky|thumb|ring/.test(name)
    const n=V().fromBufferAttribute(normal,i)
    // The leggings follow the actual weighted surface all the way through the knee.
    const leg=!hand && p.y<990 && Math.abs(p.x)<280
    const region=hand ? 27 : leg ? 28 : FABRIC
    const thickness=hand?2.65:leg?5:2
    p.addScaledVector(n,thickness)
    if(!hand && p.y>930 && p.y<1150){
      const inset=1-.18*smooth(930,1030,p.y)
      p.x*=inset
      p.z=30+(p.z-30)*inset
    }
    const glove=hand?palms[Number(p.x>0)](p,n,name):null
    ids[i]=put(p,weights,graphite,CLOTH,glove?.uv,
      [glove?.joint??0,glove?.facing??0,region,glove?.depth??0],n)
  }
  const indices=source.geometry.index.array
  for(let i=0;i<indices.length;i+=3){
    const a=ids[indices[i]],b=ids[indices[i+1]],c=ids[indices[i+2]]
    if(a!=null&&b!=null&&c!=null) tri(a,b,c)
  }
}

// Each station is height, half-width, depth, forward offset and centre-front drop.
function shell(table,stations,skin,color,frame=p=>p,tile=0){
  const bottom=stations[0][0], height=stations.at(-1)[0]-bottom
  table.panel(64,stations.length-1,(u,v,i,j)=>{
    const [y,w,d,z=0,drop=0]=stations[j]
    const a=(u-.5)*TAU, f=Math.cos(a)
    const p=frame(V(w*signed(Math.sin(a),.91),y-drop*Math.max(0,f)**5,z+d*signed(f,.91)))
    const uv=[u,1-(y-bottom)/height]
    return table.put(p,typeof skin==='function'?skin(p):skin,color,tile===FABRIC?CLOTH:METAL,uv,[0,0,tile])
  },{closed:true})
}

function torso(table){
  function skin(p){
    return p.y<1080 ? ribbon('hip','spine_02',smooth(935,1080,p.y))
      : ribbon('spine_02','spine_03',smooth(1080,1180,p.y))
  }
  // The bodice cross sections: height, half-width, depth, forward offset and centre-front drop.
  const cut=[[938,140,108,20,44],[949,155,114,25,26],[1000,146,108,35,8],
    [1068,135,105,32],[1134,137,109,31],[1195,152,119,29],[1250,181,126,26],
    [1302,194,124,22],[1350,192,112,17],[1394,169,96,13],[1426,111,81,17],
    [1444,77,70,20]]
  // The graphite rib knit underneath shows through every panel gap.
  shell(table,cut,skin,0x23252c,undefined,CHEST)

  // Fit a point to the bodice cross sections; lift moves it along the shell normal.
  function fit(y,a,lift=0,sections=cut){
    let k=sections.findIndex(row=>row[0]>=y)
    if(k<0) k=sections.length-1
    const prev=sections[Math.max(0,k-1)], next=sections[k]
    const t=k?(y-prev[0])/(next[0]-prev[0]):0
    const w=mix(prev[1],next[1],t), d=mix(prev[2],next[2],t), z=mix(prev[3],next[3],t)
    return V((w+lift)*signed(Math.sin(a),.91),y,z+(d+lift)*signed(Math.cos(a),.91))
  }
  // Hard plates share skin weights and region 29; the fourth brush lane picks the finish pattern.
  function sheet(cols,rows,sample,opts){
    table.panel(cols,rows,(u,v,i,j)=>{
      const r=sample(u,v,i,j)
      const edge=Math.min(i,cols-i,j,rows-j)
      const lift=r.lift-(edge===0?(r.bevel??2.6):edge===1?(r.bevel??2.6)*.28:0)
      const p=fit(r.y,r.a,lift)
      return table.put(p,skin(p),r.colour,METAL,[u,v],[0,0,29,r.flag])
    },opts)
  }

  // Back: brushed gunmetal shield split by a raised spine, pearl scapular yoke and two lumbar lames.
  for(const side of [-1,1]){
    sheet(32,16,(u,v)=>{
      const a=Math.PI-side*(.10+1.02*u)
      const low=1196+70*u**1.4, high=1409-92*u**1.35
      return {y:mix(low,high,v),a,lift:13.2,bevel:3,colour:gunmetal,flag:BACKPLATE}
    },{reverse:side<0})
    sheet(28,6,(u,v)=>{
      const a=Math.PI-side*(.17+1.06*u)
      const low=1370+8*u, high=1411-16*smooth(.45,1,u)
      return {y:mix(low,high,v),a,lift:15.2,colour:pearl,flag:PLATE}
    },{reverse:side<0})
    for(const [low0,top0,lift,colour] of [[1090,1144,9.6,pearlDeep],[1150,1198,10.6,pearlShade]]){
      sheet(24,6,(u,v)=>{
        const a=Math.PI-side*(.15+1.04*u)
        const low=low0+26*u, high=top0+10*u
        return {y:mix(low,high,v),a,lift,colour,flag:PLATE}
      },{reverse:side<0})
    }
  }
  sheet(8,16,(u,v)=>{
    const t=u*2-1
    const swell=.42+.58*Math.sin(Math.PI*Math.min(1,Math.max(0,v)))**.55
    return {y:1210+194*v,a:Math.PI+t*.105*swell,lift:15.4,bevel:2.2,colour:gunmetalLite,flag:BRUSHED}
  },{reverse:true})
  // Two restrained bronze arcs frame the back shield.
  for(const side of [-1,1]){
    const arc=Array.from({length:17},(_,k)=>{
      const t=k/16
      const delta=.36+.62*Math.sin(Math.PI*t)**.75
      const y=1236+156*t
      return fit(y,Math.PI-side*delta,14.6)
    })
    table.cord(arc,1.5,skin,bronze,METAL,{n:6,flat:.85,extra:()=>[0,0,29,BRONZE]})
  }

  // Front: white rib arch tucked under the dark breastplate, then four segmented abdominal lames.
  sheet(48,8,(u,v)=>{
    const t=u*2-1, aa=Math.abs(t), a=t*1.30
    const low=1154+40*smooth(.08,1,aa)**1.5
    return {y:mix(low,low+46+18*smooth(.2,1,aa),v),a,lift:11.8,colour:pearl,flag:PLATE}
  })
  const rowsAbs=[[1004,1046],[1044,1088],[1086,1130],[1128,1172]]
  for(let r=0;r<rowsAbs.length;r++){
    const [low,high]=rowsAbs[r], base=9.0+.6*r
    sheet(24,8,(u,v)=>{
      const t=u*2-1
      return {y:mix(low,high,v),a:t*(.50-.025*v),lift:base,bevel:2.2,colour:pearl,flag:ABDOMEN}
    })
    for(const side of [-1,1]){
      sheet(12,8,(u,v)=>{
        const a=side*(.63+u*.50)
        return {y:mix(low+1.5,high-1.5,v),a,lift:base-.8,bevel:2.0,colour:pearlShade,flag:FLANK}
      },{reverse:side<0})
    }
  }

  // Glossy pearl flank panels from the waist to the armpit.
  for(const side of [-1,1]){
    sheet(28,18,(u,v)=>{
      const a=side*(1.04+u*.46)
      const low=1073+28*u
      const high=1290+28*smooth(0,.85,u)
      return {y:mix(low,high,v),a,lift:9.8+1.4*smooth(0,1,u),bevel:3,colour:pearlShade,flag:PLATE}
    },{reverse:side<0})
    const piping=Array.from({length:13},(_,k)=>{
      const t=k/12
      return fit(1098+188*t,side*(1.055+.015*Math.sin(t*Math.PI)),11.6)
    })
    table.cord(piping,1.5,skin,bronze,METAL,{n:6,flat:.8,extra:()=>[0,0,29,BRONZE]})
  }

  // Rear waist, from the launch sequence at 40–42 s. The central shield
  // dips below the belt and the hip guards leave a dark flex channel.
  const hipCut=[[818,184,111,14],[862,174,121,12],[906,163,123,14],
    [938,155,117,17],...cut.slice(1)]
  function waist(cols,rows,sample,reverse=false){
    // Turn the plate perimeter inward until it is buried in the lining.
    table.panel(cols+2,rows+2,(_,__,i,j)=>{
      const u=Math.max(0,Math.min(1,(i-1)/cols))
      const v=Math.max(0,Math.min(1,(j-1)/rows))
      const [angle,y,depth,colour]=sample(u,v)
      const edge=Math.min(i,cols+2-i,j,rows+2-j)
      const p=fit(y,Math.PI+angle,edge===0?-24:edge===1?depth-3:depth,hipCut)
      return table.put(p,skin(p),edge===0?graphite:colour,METAL,[u,v],[0,0,29,PLATE])
    },{reverse})
  }
  const ridge=a=>940+43*smooth(0,1.05,Math.abs(a))
  waist(56,8,(u,v)=>{
    const a=(2*u-1)*1.57
    return [a,ridge(a)+mix(-24,28,v),5,graphite]
  })
  waist(36,10,(u,v)=>{
    const a=(2*u-1)*mix(.28,.56,v)
    return [a,mix(855+44*Math.abs(a),ridge(a)-13,v),9,pearlShade]
  })
  for(const side of [-1,1]){
    waist(28,10,(u,v)=>{
      const a=side*mix(.36+.30*v,1.60,u)
      return [a,mix(876+26*u+13*smooth(.8,1,u),ridge(a)-11,v),7,pearlDeep]
    },side<0)
    waist(28,6,(u,v)=>{
      const a=side*(.035+1.51*u)
      return [a,ridge(a)+mix(-4,31,v),12,pearl]
    },side<0)
    sheet(24,6,(u,v)=>{
      const a=side*(.15+1.04*u)
      return {y:mix(ridge(a)+39,1082+26*u,v),a:Math.PI+a,lift:10,colour:pearlDeep,flag:PLATE}
    },{reverse:side<0})
  }

  // Waist: a narrow V belt, side hip plates and two bronze tabs.
  sheet(40,4,(u,v)=>{
    const t=u*2-1, aa=Math.abs(t)
    const low=944+28*smooth(.08,.9,aa)
    return {y:mix(low,998+8*smooth(.2,1,aa),v),a:t*1.02,lift:9.6,colour:pearl,flag:PLATE}
  })
  for(const side of [-1,1]){
    sheet(20,8,(u,v)=>{
      const a=side*(.96+u*.66)
      return {y:mix(956+16*u,1008+8*u,v),a,lift:9.0,colour:pearlShade,flag:PLATE}
    },{reverse:side<0})
    sheet(6,2,(u,v)=>{
      return {y:986+14*v-3*u,a:side*(.56+u*.18),lift:11.4,bevel:0,colour:bronze,flag:BRONZE}
    },{reverse:side<0})
  }

  // Dark metallic breastplate: a faceted shield with matte flank plates.
  sheet(40,18,(u,v)=>{
    const t=u*2-1, tt=Math.abs(t)
    const spread=.88+.34*smooth(.12,.55,v)-.13*smooth(.68,1,v)
    const rise=22*smooth(.06,.95,tt)*(1-smooth(.3,.85,v))
    const fall=84*smooth(.5,1,tt)**1.1*smooth(.56,1,v)
    return {y:1207+191*v+rise-fall,a:t*spread,lift:16,bevel:3.4,colour:gunmetal,flag:BRUSHED}
  })
  for(const side of [-1,1]){
    sheet(12,10,(u,v)=>{
      const a=side*(1.06+.42*u)
      return {y:mix(1262+26*u,1362-20*u,v),a,lift:13.2,bevel:2.8,colour:gunmetalDark,flag:0}
    },{reverse:side<0})
  }
  // Recessed bezel and inset horizontal chest light.
  sheet(16,4,(u,v)=>{
    const t=u*2-1
    const corner=1-.14*Math.max(0,smooth(.62,1,Math.abs(2*v-1)))
    return {y:1290+60*v,a:t*mix(.325,.385,v)*corner,lift:18.4,bevel:1.5,colour:ink,flag:0}
  })
  table.panel(20,5,(u,v)=>{
    const t=u*2-1
    const corner=1-.16*Math.max(0,smooth(.58,1,Math.abs(2*v-1)))
    const p=fit(1296+48*v,t*mix(.272,.332,v)*corner,19.0)
    return table.put(p,skin(p),0xbfe6ff,METAL,[u,v],[0,0,33,LENS])
  })

  // Neck seal: graphite ribbed rings inside a high pearl gorget, open at the throat.
  shell(table,[[1404,65,62,32],[1458,67,63,33],[1508,65,62,36]],'neck',0x17191e,undefined,FABRIC)
  for(let i=0;i<7;i++){
    const y=1424+12*i
    shell(table,[[y,65,62,33],[y+4,67.5,64.5,33],[y+7,65,62,33]],'neck',0x1c1f25,undefined,FABRIC)
  }
  const collar=[[1390,88,84,14],[1430,91,87,12],[1470,97,92,10],[1506,104,98,8]]
  function collarFit(y,a,lift){
    let k=collar.findIndex(row=>row[0]>=y)
    if(k<0) k=collar.length-1
    const lo=collar[Math.max(0,k-1)], hi=collar[k]
    const t=k?(y-lo[0])/(hi[0]-lo[0]):0
    const w=mix(lo[1],hi[1],t), d=mix(lo[2],hi[2],t), z=mix(lo[3],hi[3],t)
    return V((w+lift)*signed(Math.sin(a),.91),y,z+(d+lift)*signed(Math.cos(a),.91))
  }
  shell(table,[[1392,88,84,13,16],[1432,92,87,11,38],[1490,101,95,9,74],[1506,105,99,8,82]],'spine_03',0x1a1c22,undefined,FABRIC)
  for(const side of [-1,1]){
    const cols=36, rows=8
    table.panel(cols,rows,(u,v,i,j)=>{
      const d=.21+u*(Math.PI-.21), a=side*d
      const top=1432+74*smooth(.23,.72,d)+8*smooth(1.8,Math.PI,d)
      const y=mix(1394+10*smooth(.4,1.1,d),top,v)
      const edge=Math.min(i,cols-i,j,rows-j)
      const lift=5.4+1.2*(1-v)*smooth(.3,.9,d)-(edge===0?2.4:edge===1?.7:0)
      return table.put(collarFit(y,a,lift),'spine_03',pearl,METAL,[u,v],[0,0,29,PLATE])
    },{reverse:side<0})
  }
}

// Each metacarpal plate follows the measured arch of the back of the hand.
// Stop short of the finger roots so the knuckles remain free to curl.
function glovePlates(table,side,middle,normal){
  const hand=side>0?'hand_l':'hand_r'
  const wrist=table.joint(hand)
  const along=middle.clone().normalize()
  const across=normal.clone().cross(along).multiplyScalar(side)
  function plate(start,end,lift,colour){
    table.panel(24,14,(u,v,i,j)=>{
      const x=u*2-1
      const h=start+(end-start)*v-10*x*x+4*x
      const width=26+10*smooth(0,86,h)
      const edge=Math.min(i,24-i,j,14-j)
      const z=-21+12*smooth(18,108,h)+7*x*x-(edge===0?-2:lift)
      const p=wrist.clone().addScaledVector(along,h).addScaledVector(across,x*width-3)
        .addScaledVector(normal,z)
      return table.put(p,hand,colour,METAL,[u,v],[0,0,29,PLATE])
    },{reverse:side<0})
  }
  plate(8,102,2,pearlDeep)
  plate(52,99,5,pearlShade)
  plate(11,67,7,pearl)
}

export async function suit(scene,shared){
  const loader=new T.TextureLoader()
  const [asset,texture,reverse]=await Promise.all([
    new GLTFLoader().loadAsync(body),loader.loadAsync(atlas),loader.loadAsync(back)
  ])
  for(const sheet of [texture,reverse]){
    sheet.flipY=false
    sheet.anisotropy=4
  }
  const table=cuttingTable(asset)
  const bone=name=>table.bones[table.index[name]]
  undersuit(table)
  torso(table)
  helmet(table)
  const limbs=[]
  for(const s of [-1,1]){
    const side=s>0?'_l':'_r'
    const part=name=>bone(name+side)
    sleeve(table,s)
    tailorBoot(table,s)
    const hand=part('hand'),boot=part('foot')
    const palm=new T.Group()
    hand.add(palm)
    const middle=table.joint('middle_01'+side).sub(table.joint('hand'+side))
    palm.position.copy(middle).multiplyScalar(.00056)
    const across=table.joint('index_01'+side).sub(table.joint('pinky_01'+side))
    const normal=across.cross(middle).normalize().multiplyScalar(-s)
    glovePlates(table,s,middle,normal)
    palm.quaternion.setFromUnitVectors(V(0,-1,0),normal)
    limbs.push({s,arm:part('upperarm'),elbow:part('lowerarm'),hand,hip:part('upperleg'),
      knee:part('lowerleg'),boot,palm,normal,middle:middle.normalize(),
      palmJet:plume(palm,-.025,0,.031,s),soleJet:plume(boot,-.098,.024,.044,s*2)})
  }
  // Keep the housing last so failure can expose the intact back plate.
  table.wear(255)
  pack(table)
  const actor=table.finish(paint(texture,reverse,shared))
  const {index}=actor.geometry
  const packStart=index.array.findIndex(i=>actor.userData.parts[i]===255)
  function showPack(on){
    actor.geometry.setDrawRange(0,on?index.count:packStart)
  }
  cavities(actor.geometry)
  if(shared){
    actor.castShadow=true
    actor.customDepthMaterial=depth(actor.material.uniforms)
  }
  const root=new T.Group()
  scene.add(root)
  root.add(asset.scene)
  asset.scene.position.y=-table.joint('hip').y*.001
  return {root,table,showPack,limbs,spine:bone('spine_02'),head:bone('head')}
}
