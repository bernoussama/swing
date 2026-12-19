// Continuous air and turbine layers plus short envelopes for flight events.
export function flightSound(){
  let ctx,master,wind,jet,whine,noise,lit=false
  function voice(type,hz,level){
    const source=type==='noise'?ctx.createBufferSource():ctx.createOscillator()
    const gain=ctx.createGain()
    let frequency
    if(type==='noise'){
      source.buffer=noise
      source.loop=true
      const filter=ctx.createBiquadFilter()
      filter.type='bandpass'
      filter.Q.value=.7
      source.connect(filter).connect(gain)
      frequency=filter.frequency
    }else{
      source.type=type
      source.connect(gain)
      frequency=source.frequency
    }
    frequency.value=hz
    gain.gain.value=level
    gain.connect(master)
    source.start()
    return {source,frequency,volume:gain.gain}
  }
  function unlock(){
    if(!window.AudioContext) return
    if(!ctx){
      ctx=new AudioContext()
      master=ctx.createGain()
      master.gain.value=0
      master.connect(ctx.destination)
      noise=ctx.createBuffer(1,2*ctx.sampleRate,ctx.sampleRate)
      const data=noise.getChannelData(0)
      for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1
      wind=voice('noise',500,0)
      jet=voice('noise',130,0)
      whine=voice('sine',95,0)
    }
    if(ctx.state==='suspended') ctx.resume().catch(()=>{})
  }
  function sweep(type,hz,end,volume,duration){
    const v=voice(type,hz,.0001), t=ctx.currentTime
    v.frequency.exponentialRampToValueAtTime(end,t+duration)
    v.volume.linearRampToValueAtTime(volume,t+.018)
    v.volume.exponentialRampToValueAtTime(.0001,t+duration)
    v.source.stop(t+duration)
  }
  function quiet(){
    if(ctx) master.gain.setTargetAtTime(0,ctx.currentTime,.03)
    lit=false
  }
  function step(move,motor,volume){
    if(!ctx||document.hidden||!volume) return quiet()
    const t=ctx.currentTime, speed=move.speed, thrust=motor.thrust
    const {proximity,exploded,burning,event,age}=move.risk
    master.gain.setTargetAtTime(volume,t,.04)
    wind.frequency.setTargetAtTime(320+900*speed+1300*proximity,t,.08)
    wind.volume.setTargetAtTime(speed*(.19+.32*proximity),t,.05)
    jet.frequency.setTargetAtTime(100+230*thrust,t,.08)
    jet.volume.setTargetAtTime(.34*thrust+(burning?.2:0),t,.06)
    whine.frequency.setTargetAtTime(90+90*thrust+80*speed,t,.1)
    whine.volume.setTargetAtTime(.025*thrust,t,.06)
    if(!lit&&thrust>.3) sweep('noise',160,1800,.32,.38)
    lit=thrust>.3
    if(move.launch||exploded||motor.impact?.speed>9){
      const power=exploded?1:move.launch?.65:Math.min(.8,motor.impact.speed/70)
      sweep('sine',125,32,.38*power,.45)
      sweep('noise',exploded?2100:850,80,power,exploded?1.5:.55)
    }
    if(age===0&&event==='Near miss') sweep('noise',2300,180,.36,.34)
  }
  return {unlock,quiet,step}
}
