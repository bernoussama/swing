import {boostStatus,thrustPower,burstPercent,HOT_RESET,EMPTY_RESET} from './momentum.js'

const percent=n=>Math.round(n*100)+'%'
const write=(el,value)=>{if(el.textContent!==value) el.textContent=value}

export function flightHud(){
  const el=id=>document.getElementById(id)
  const visor=el('visor'), toggle=el('hudToggle'), flash=el('shock'), warning=el('warning')
  const boost=el('boost'), damage=el('damage'), heat=el('heat'), battery=el('battery')
  const caption=warning.querySelector('span'), title=warning.querySelector('strong')
  for(const side of visor.querySelectorAll('.cluster')){
    side.insertAdjacentHTML('afterbegin',`<svg class="rail" viewBox="0 0 40 260" preserveAspectRatio="none" aria-hidden="true">
      <path d="M32 1 Q-24 130 32 259"/>
      <path d="M37 1 Q-19 130 37 259" stroke-width="5" stroke-dasharray="1 6"/>
      <path d="M32 1 Q-24 130 32 259" pathLength="100" stroke-width="3" stroke-dasharray="13 8 3 52 3 8 13"/>
    </svg>`)
  }
  for(const meter of visor.querySelectorAll('.dial i')){
    meter.innerHTML=`<svg viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 3 Q50 11 120 5" pathLength="100"/>
      <path d="M0 3 Q50 11 120 5" pathLength="100"/>
    </svg>`
  }
  let visible=true
  try{visible=localStorage.getItem('peregrine-hud')!=='off'}catch{}
  toggle.setAttribute('aria-pressed',String(visible))
  toggle.onclick=()=>{
    visible=!visible
    toggle.setAttribute('aria-pressed',String(visible))
    try{localStorage.setItem('peregrine-hud',visible?'on':'off')}catch{}
  }
  function meter(node,n,warn){
    write(node.querySelector('strong'),percent(n))
    node.style.setProperty('--level',percent(n))
    node.classList.toggle('warn',warn)
  }
  return function draw(momentum,m,input,move,k){
    const r=move.risk
    const hit=r.hitAge<.55
    flash.hidden=!momentum||!hit
    if(!flash.hidden){
      const t=r.hitAge/.55
      flash.style.opacity=(.4+.6*Math.min(1,r.loss*3))*(1-t)**2
    }
    visor.hidden=!visible||!momentum
    el('readout').hidden=!visible||momentum
    if(visor.hidden) return
    write(el('speed'),m.travel.length().toFixed(1))
    write(el('vertical'),'V/S  '+(m.travel.y>.05?'+':'')+m.travel.y.toFixed(1)+' m/s')
    write(el('powerLeft'),r.damage?'Thrust '+percent(thrustPower(r.damage,k)):'')
    write(el('phase'),move.mode==='Burst'?'Boost':move.mode)
    write(el('passes'),r.passes?'Near misses  '+r.passes:'')
    meter(damage,r.damage,r.burning||r.damage===1)
    write(damage.querySelector('span'),r.damage===1?'Pack destroyed':r.burning?'Pack on fire':m.drifting?'Thrusters off':'')
    const state=boostStatus(m,input,k)
    const active=(m.thrust===1||move.burstAge<.4)&&!m.drifting&&!input.hover
    const status=active&&!m.hot&&!m.empty?'Active':state==='Ready'&&move.mode==='Windup'?'Priming':state
    boost.classList.toggle('warn',status===state&&state!=='Ready')
    write(boost.querySelector('strong'),status)
    const reasons=[]
    if(m.hot) reasons.push('Cool to '+percent(HOT_RESET))
    if(m.empty) reasons.push('Charge to '+percent(EMPTY_RESET))
    if(status==='Hold only') reasons.push('Tap needs '+burstPercent(k)+'%')
    if(input.drift) reasons.push('Release V / RMB')
    if(input.hover) reasons.push('Release X')
    write(boost.querySelector('span'),reasons.join(' · '))
    heat.hidden=!k.heatEnabled
    battery.hidden=!k.battery
    if(k.heatEnabled) meter(heat,m.heat,m.hot||m.heat>=.85)
    if(k.battery) meter(battery,m.energy,m.empty||m.energy<.2)
    const collision=r.hitAge<1.65
    warning.hidden=!collision&&!(r.event==='Near miss'&&r.age<1)
    if(warning.hidden) return
    warning.classList.toggle('warn',collision)
    warning.style.opacity=Math.min(1,((collision?1.65:1)-(collision?r.hitAge:r.age))*4)
    if(collision){
      const delta=r.loss<.01?'<1%':percent(r.loss)
      write(title,'Collision  +'+delta+' damage')
      write(caption,r.damage===1?'Back thruster destroyed · '+k.limp+'% thrust':r.burning?'Back thruster on fire':r.event==='Spin save'?'Spin reduced damage':'')
    }else{
      write(title,'Near miss')
      write(caption,r.saved?'Recovered '+r.saved+'%':'')
    }
  }
}
