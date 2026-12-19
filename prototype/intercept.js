import {Vector3, MathUtils} from 'three'
import {route as original,loop} from './pursuit.js'
import {drone} from './drone.js'

export function intercept(scene,rig,motor,settings){
  const craft=drone(rig), target=craft.root
  scene.add(target)
  const marker=document.querySelector('#marker'), status=document.querySelector('#objective')
  let route=original, length=route.getLength()
  const track=targetMarker(marker), ahead=new Vector3(), relative=new Vector3(), delta=new Vector3()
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

  function step(dt,camera){
    if(!enabled||caught) return
    if(motor.active){
      elapsed+=dt
      distance=(distance+dt*settings.droneSpeed)%length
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
  return {reset,step}
}

export function targetMarker(marker){
  const screen=new Vector3()
  return function track(camera,position,range){
    camera.updateMatrixWorld()
    screen.copy(position).applyMatrix4(camera.matrixWorldInverse)
    const behind=screen.z>=0
    if(behind) screen.z=-.01
    screen.applyMatrix4(camera.projectionMatrix)
    const w=innerWidth/2,h=innerHeight/2
    let x=screen.x*w,y=-screen.y*h
    if(behind&&Math.abs(x)+Math.abs(y)<1) x=w
    const scale=Math.max(Math.abs(x)/Math.max(1,w-50),Math.abs(y)/Math.max(1,h-92),1)
    marker.classList.toggle('edge',scale>1||behind)
    marker.style.setProperty('--bearing',Math.atan2(y,x)+'rad')
    marker.style.transform='translate('+x/scale+'px,'+y/scale+'px)'
    marker.querySelector('span').textContent=Math.round(range)+' m'
  }
}
