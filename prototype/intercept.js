import {Vector3, MathUtils} from 'three'
import {route as original,loop} from './pursuit.js'
import {drone} from './drone.js'

export function intercept(scene,rig,motor,settings,track){
  const craft=drone(rig), target=craft.root
  scene.add(target)
  const marker=document.querySelector('#marker'), status=document.querySelector('#objective')
  let route=original, length=route.getLength()
  const ahead=new Vector3(), relative=new Vector3(), delta=new Vector3()
  let distance, elapsed, caught, enabled
  function reset(on,made){
    route=made?loop(made.orbs):original
    length=route.getLength()
    enabled=on
    elapsed=distance=0
    caught=false
    marker.hidden=status.hidden=!on
    target.visible=on
    route.getPointAt(0,target.position)
    relative.subVectors(target.position,motor.position)
  }

  // `lesson` parks the drone out of sight until the pilot can fly, then slows it.
  function step(dt,camera,lesson){
    if(!enabled||caught) return
    if(lesson){
      const away=lesson.parked
      // Begin the first chase well ahead, wherever the pilot stopped.
      if(!away&&!target.visible){
        do route.getPointAt((distance+=10)/length,target.position)
        while(distance<length-10&&target.position.distanceTo(motor.position)<180)
        relative.subVectors(target.position,motor.position)
      }
      marker.hidden=status.hidden=away
      target.visible=!away
      if(away) return
    }
    if(motor.active){
      elapsed+=dt
      distance=(distance+dt*(lesson?.droneSpeed??settings.droneSpeed))%length
    }
    route.getPointAt(distance/length,target.position)
    target.lookAt(route.getPointAt(((distance+1)%length)/length,ahead))
    craft.update(elapsed)
    // Closest pass of the two moving bodies, including between slow frames.
    delta.copy(relative).negate()
    relative.subVectors(target.position,motor.position)
    delta.add(relative)
    const fraction=MathUtils.clamp(relative.dot(delta)/(delta.lengthSq()||1),0,1)
    const miss=delta.multiplyScalar(-fraction).add(relative).length()
    const range=relative.length()
    if(motor.active&&miss<=settings.capture&&motor.reach(motor.position,ahead.copy(relative).normalize(),range)>=range-.01){
      caught=true
      marker.hidden=true
      target.visible=false
      status.textContent='Intercepted in '+(elapsed-dt*fraction).toFixed(2)+' s  ·  R to retry'
      return
    }
    track(camera,target.position,range)
    status.textContent=motor.active?'Intercept  ·  '+elapsed.toFixed(1)+' s  ·  Get within '+settings.capture+' m':
      'Catch the drone  ·  W to launch'
  }
  return {reset,step,get caught(){return !!caught},get elapsed(){return elapsed||0},get target(){return enabled&&!caught?target.position:null}}
}

export function targetMarker(marker){
  const screen=new Vector3(), label=marker.querySelector('span')
  const instruments=document.querySelectorAll('.cluster')
  const overhead=document.querySelectorAll('nav,#objective,#warning')
  const keys=document.querySelector('#keys')
  let side=0, top=0, bottom=0, width=0, behind=false
  // Keep the bearing from screen centre. Only shorten the ray when the
  // reticle or its distance label would enter an instrument or leave the view.
  function place(){
    const w=innerWidth/2, h=innerHeight/2
    let x=screen.x*w, y=-screen.y*h
    if(behind&&Math.abs(x)+Math.abs(y)<1) x=w
    const dx=Math.max(1,w-side-Math.max(24,width/2)-10)
    const dy=Math.max(1,y<0?h-top-34:h-bottom-55)
    const scale=Math.max(Math.abs(x)/dx,Math.abs(y)/dy,behind?0:1)
    marker.classList.toggle('edge',scale>1||behind)
    marker.style.setProperty('--bearing',Math.atan2(y,x)+'rad')
    marker.style.transform='translate('+x/scale+'px,'+y/scale+'px)'
  }
  // Measure on layout changes, outside the flight loop.
  const resize=new ResizeObserver(()=>{
    const [left,right]=Array.from(instruments,node=>node.getBoundingClientRect())
    side=Math.max(left.right,right.width?innerWidth-right.left:0)
    top=Math.max(...Array.from(overhead,node=>node.getBoundingClientRect().bottom))
    bottom=keys.offsetHeight?innerHeight-keys.getBoundingClientRect().top:0
    width=label.offsetWidth
    if(!marker.hidden) place()
  })
  for(const node of [document.body,...instruments,...overhead,keys,label]) resize.observe(node)
  return function track(camera,position,range){
    camera.updateMatrixWorld()
    screen.copy(position).applyMatrix4(camera.matrixWorldInverse)
    behind=screen.z>=0
    if(behind) screen.z=-.01
    screen.applyMatrix4(camera.projectionMatrix)
    const text=Math.round(range)+' m'
    if(label.textContent!==text) label.textContent=text
    place()
  }
}
