// A first flight in four short steps. Each one waits for the pilot to do it.
const steps=[
  {say:'Hold W to launch',hint:'Click, then move the mouse to steer',done:s=>s.speed>15},
  {say:'Hold Shift to boost',hint:'Keep W held',done:s=>s.boosted>.8},
  {say:'Let go to brake',hint:'The suit stops and hovers by itself',done:s=>s.speed<4},
  {say:'Catch the drone',hint:'Follow the marker. Hold W and Shift to close in',done:s=>s.caught},
  {say:'You can fly',hint:'J picks a mission · ? shows every control',done:s=>s.age>6}
]
const chase=3

export function lesson(){
  let at=0, boosted=0, age=0
  return {
    get over(){return at>=steps.length},
    get text(){return steps[at]},
    get label(){return at>chase?'':at+1+' of '+(chase+1)},
    get parked(){return at<chase},
    // Slower than the mission's 80 m/s, so a first boost catches it.
    droneSpeed:45,
    // A retry repeats the flying steps, or only the chase once they're done.
    retry(){at=at<chase?0:Math.min(at,chase);boosted=age=0},
    step(dt,{speed,boosting,caught}){
      if(at>=steps.length) return
      age+=dt
      if(boosting) boosted+=dt
      if(steps[at].done({speed,boosted,caught,age})){at++;age=0}
    }
  }
}
