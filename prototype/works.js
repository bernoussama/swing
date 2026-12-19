import {Batch} from '../src/world/batch.js'

// The railway crossing and power house from the flight clip, fitted to the waterfront.
// Gate centres also locate the physical openings. Axis is the direction of travel.
export const crossing=[53,9,-80,9,'z']
export const tunnel=[[112,7,-166,6,'x'],[151,1,-181,5,'x'],[190,6,-166,6,'x']]
export const gantry=[305,5,-173,8,'x']
export const entrance=[374,5,-173,7,'x']
export const exit=[420,5,-173,6,'x']

const concrete={kind:'stone',color:0xb4a799}, steel={kind:'iron',color:0x384050}
const pipe={kind:'paint',color:0x368689}, red={kind:'paint',color:0xb13c27}
const yellow={kind:'paint',color:0xf6b533}, tin={kind:'zinc',color:0x8794a0}
const white={kind:'paint',color:0xffebca}, lamp={kind:'light',color:0xffce83,glow:-1.6}

export function works(ctx){
  const b=new Batch()
  function solid(x,y,z,w,h,d,style){
    b.box(x,y,z,w,h,d,style)
    ctx.shapes.push({x,y,z,w,h,d,tag:'building'})
  }
  const [cx,,cz]=crossing
  // Span the whole block between the two existing buildings.
  const west=-45, east=73, length=east-west, centre=(west+east)/2
  solid(centre,21,cz,length,3,13,concrete)
  for(const x of [-19,11]) solid(x,0,cz,3,40,10,concrete)
  for(const side of [-1,1]){
    solid(cx+side*12,0,cz,3,40,10,concrete)
    b.box(cx+side*12,18.5,cz,5,2,11,concrete)
    b.box(centre,21,cz+side*6.5,length,.45,.18,yellow)
    solid(centre,23,cz+side*6,length,1,1,steel)
    for(const dz of [-1,1]) b.box(centre,22.7,cz+side*3+dz,length,.35,.24,steel)
  }
  for(let i=west;i<east;i+=2) b.box(i,22.55,cz,.45,.16,10,steel)
  for(let i=-8;i<=8;i+=4) b.box(cx+i,19.45,cz,1,.12,6,lamp)

  const [gx,,z]=gantry, [a]=entrance, [end]=exit
  const mid=(a+end)/2, span=end-a
  // A second series of striped portals like the maintenance bay in the clip.
  // Stagger their centres so a level line cannot clear the entire run.
  const floor=-8, roof=17
  solid(151,floor-1,z,82,2,34,concrete)
  solid(151,roof+1,z,82,2,34,tin)
  for(const side of [-1,1]){
    solid(151,4.5,z+side*16,82,25,2,steel)
    b.box(151,13,z+side*15,82,1,.15,lamp)
    b.rod([110,10,z+side*14],[192,10,z+side*14],.65,pipe,12)
    for(let x=112;x<=190;x+=13){
      solid(x,-17,z+side*13,2,16,3,concrete)
      b.box(x,16.6,z+side*7,.5,.45,15,red)
      b.box(x,16.3,z+side*5,.55,.18,6,lamp)
    }
  }
  for(const [x,y,centre,r] of tunnel){
    const half=r+1, bottom=y-half, top=y+half
    solid(x,(top+roof)/2,z,2,roof-top,30,concrete)
    solid(x,(bottom+floor)/2,z,2,bottom-floor,30,concrete)
    for(const side of [-1,1]){
      const outer=z+side*15, inner=centre+side*half
      solid(x,y,(inner+outer)/2,2,half*2,Math.abs(outer-inner),tin)
      for(let i=0;i<8;i++) b.box(x,bottom+half*(i+.5)/4,inner+side*.4,2.1,half/4,.8,i%2?red:white)
      b.box(x,y+side*(half+.3),centre,2.1,.6,2*half,yellow)
    }
  }
  // A pier with two pressure lines, banded stacks and a maintenance bridge.
  solid((gx+end)/2,-7,z,end-gx+30,4,52,concrete)
  for(const side of [-1,1]){
    const line=z+side*12, stack=z+side*20
    for(let x=gx-10;x<end+15;x+=23) solid(x,-16,stack,4,16,4,concrete)
    b.rod([gx-12,2,line],[a,2,line],2.8,pipe,24)
    ctx.shapes.push({x:(gx-12+a)/2,y:2,z:line,w:a-gx+12,h:5.6,d:5.6})
    for(let x=gx-10;x<a;x+=10){
      b.rod([x,2,line],[x+.45,2,line],2.98,red,24)
      solid(x,-2.8,line,1.3,4.4,6,steel)
    }
    for(const x of [gx,gx+46]){
      const high=x===gx?49:35
      ctx.shapes.push({x,y:(high-5)/2,z:stack,h:high+5,r:4})
      for(let y=-5;y<high;y+=5){
        const top=Math.min(high,y+5)
        b.rod([x,y,stack],[x,top,stack],4,y>=high-20&&y%10===0?red:concrete,24)
        b.rod([x,top-.2,stack],[x,top,stack],4.12,steel,24)
      }
      b.rod([x,high,stack],[x,high+.1,stack],3.6,steel,24)
      b.box(x,high+.25,stack-3.8,.55,.5,.55,lamp)
    }
    solid(gx,10,line,4,30,5,steel)
    for(let y=6;y<25;y+=6) b.box(gx,y,line,4.1,2.4,5.1,yellow)
  }
  solid(gx,17,z,4,2,28,red)
  for(const side of [-1,1]){
    const x=gx+side*1.9
    ctx.shapes.push({x,y:19.5,z,w:.3,h:3,d:28})
    b.box(x,21,z,.28,.35,28,red)
    for(let i=-14;i<14;i+=2){
      b.beam([x,18,z+i],[x,21,z+i+1],.24,.24,red)
      b.beam([x,21,z+i+1],[x,18,z+i+2],.24,.24,red)
    }
    b.box(x,16,z,.35,.16,14,lamp)
  }
  // Corrugated turbine hall. Both end walls are cut around real doorways.
  solid(mid,-4,z,span,2,36,steel)
  solid(mid,20,z,span+2,1,37,steel)
  for(const side of [-1,1]){
    solid(mid,8,z+side*17.5,span,23,1,tin)
    b.box(mid,15,z+side*17,span,2,.16,lamp)
    b.box(mid,-2.97,z+side*5,span,.06,.2,yellow)
    b.rod([a,16,z+side*12],[end,16,z+side*12],.5,red,10)
  }
  for(let x=a;x<=end;x+=span/6){
    solid(x,18,z,.5,2,35,steel)
    for(const side of [-1,1]){
      b.box(x,7,z+side*16.8,.55,22,.6,steel)
      b.box(x,16.95,z+side*6,.45,.1,6,lamp)
    }
  }
  for(const [x,,,r] of [entrance,exit]){
    const gap=r+1
    solid(x,16.5,z,1,6,36,tin)
    for(const side of [-1,1]){
      solid(x,5,z+side*(18+gap)/2,1,17,18-gap,tin)
      for(let i=gap+1;i<18;i+=.8) b.box(x,7.8,z+side*i,1.16,22,.12,steel)
      for(let i=0;i<8;i++) b.box(x,-2+2*i,z+side*(gap+.4),1.4,2,.8,i%2?red:white)
      b.box(x,16,z+side*9,1.2,1.9,17,lamp)
    }
    b.box(x,13.8,z,1.5,.6,2*gap+1.6,red)
  }
  b.build(ctx,{name:'Waterfront power station'})
}
