import {maker} from './maker/maker.js'
import {loop} from './pursuit.js'
import {Vector3} from 'three'
import {island} from './flight-map.js'

const key=name=>(island?'peregrine-path-manhattan-':'peregrine-path-')+name
function read(name){
  try{return JSON.parse(localStorage.getItem(key(name)))??{}}catch{return {}}
}
function save(name,data){
  try{localStorage.setItem(key(name),JSON.stringify(data))}catch{}
}

export function editor(ctx,motor,actor,draw,finish,saved){
  const paths={Intercept:read('Intercept'),Checkpoints:read('Checkpoints')}
  const makers={}
  let current
  function open(name,yaw,pitch){
    const chase=name==='Intercept', data=paths[name]
    const leave=()=>{current.close();current=null;finish(name)}
    const use=made=>{data.active=made;save(name,data);saved?.(name,made?'custom':'default');leave()}
    const resume=!!makers[name]
    current=makers[name]??=maker({
      ctx,chase,game:{actor,motor,t:0,lens:{yaw:-yaw,pitch:-pitch}},
      title:chase?'Drone path':'Course maker',saved:data.draft,
      keep(bench){
        data.draft={start:bench.start,orbs:bench.orbs}
        save(name,data)
      },
      pose:draw,exit:leave,restore:()=>use(null),
      test(made){
        if(chase){
          if(made.orbs.length<3) return current.tell('Place at least 3 orbs for the drone loop')
          // Curves can cut corners even when all the orbs are clear.
          const route=loop(made.orbs), a=new Vector3(), b=new Vector3(), delta=new Vector3()
          const count=Math.ceil(route.getLength()/3)
          route.getPointAt(0,a)
          for(let i=1;i<=count;i++){
            route.getPointAt(i/count,b)
            const length=delta.subVectors(b,a).length()
            if(motor.reach(a,delta.normalize(),length)<length-.001)
              return current.tell('Drone path blocked near '+Math.round(a.x)+', '+Math.round(a.y)+', '+Math.round(a.z))
            a.copy(b)
          }
        }
        use(made)
      }
    })
    current.open(resume)
    if(chase) current.tell('Set your start, then place 3 or more orbs for the drone to loop through',4000)
  }
  return {open,get active(){return !!current},frame:dt=>current.frame(dt),path:name=>paths[name]?.active}
}
