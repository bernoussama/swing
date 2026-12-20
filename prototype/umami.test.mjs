import test from 'node:test'
import assert from 'node:assert/strict'
import {createUmami, host, productionHost, scriptSrc, websiteId} from './umami.js'

function browser(overrides={}){
  const scripts=[]
  const events=[]
  const fetches=[]
  const env={
    location:{hostname:productionHost,pathname:'/',search:''},
    document:{
      title:'Jetverse — Open-world flight',
      referrer:'https://example.com/',
      head:{
        appendChild(script){
          scripts.push(script)
          queueMicrotask(()=>{
            if(overrides.failScript){
              script.onerror?.(new Error('blocked'))
              return
            }
            env.umami={
              track:(name,data)=>events.push({name,data}),
              identify:()=>events.push({identify:true})
            }
            script.onload?.()
          })
        }
      },
      createElement(tag){
        const attrs={}
        return {
          tag,attrs,defer:false,src:'',onload:null,onerror:null,
          setAttribute(name,value){attrs[name]=String(value)},
          getAttribute(name){return attrs[name]},
          addEventListener(){}
        }
      },
      querySelector(){return null}
    },
    fetch:async(url,init)=>{
      fetches.push({url,init})
      return {ok:true}
    },
    ...overrides.env
  }
  return {
    env,scripts,events,fetches,
    client:createUmami(env,{websiteId:overrides.websiteId??'test-website-id',...overrides.options})
  }
}

async function settle(){
  await Promise.resolve()
  await Promise.resolve()
}

test('the checked-in tracker uses the Jetverse website ID and a.js',()=>{
  assert.equal(websiteId,'01a294e3-e641-714d-a04b-57792f664049')
  assert.equal(scriptSrc,host+'/a.js')
  assert.equal(host,'https://stats.bernoussama.com')
})

test('the tracker stays unloaded without a website ID or off production',async()=>{
  const missing=browser({websiteId:''})
  missing.client.visit()
  missing.client.track('city',{city:'manhattan'})
  await settle()
  assert.equal(missing.scripts.length,0)
  assert.equal(missing.events.length,0)
  assert.equal(missing.fetches.length,0)

  const local=browser()
  local.env.location.hostname='localhost'
  const client=createUmami(local.env,{websiteId:'test-website-id'})
  client.visit()
  client.track('flight-start',{city:'sunset'})
  await settle()
  assert.equal(local.scripts.length,0)
  assert.equal(local.events.length,0)
})

test('production injects the supported a.js tag and lets it record the visit',async()=>{
  const {client,scripts,events,fetches}=browser()
  client.visit()
  await settle()
  assert.equal(scripts.length,1)
  assert.equal(scripts[0].defer,true)
  assert.equal(scripts[0].src,scriptSrc)
  assert.equal(scripts[0].getAttribute('data-website-id'),'test-website-id')
  assert.equal(scripts[0].getAttribute('data-domains'),productionHost)
  assert.equal(events.length,0)
  assert.equal(fetches.length,0)
})

test('gameplay events wait for the tracker and keep only allowed names',async()=>{
  const {client,scripts,events,fetches}=browser()
  client.track('city',{city:'manhattan'})
  client.track('flight-start',{city:'manhattan'})
  client.track('mode',{mode:'Classic'})
  client.track('mission',{mission:'Checkpoints'})
  client.track('mission-outcome',{mission:'Intercept',result:'complete',city:'sunset',time:12.4,run:'sunset · Momentum · Intercept · Waterfront · Medium · complete · 12.4s'})
  client.track('difficulty',{level:'Hard',city:'manhattan'})
  client.track('maker',{action:'custom',mission:'Checkpoints',city:'sunset'})
  client.track('keydown',{key:'KeyW'})
  client.track('identify',{id:'pilot-1'})
  await settle()
  assert.equal(scripts.length,1)
  assert.deepEqual(events,[
    {name:'city',data:{city:'manhattan'}},
    {name:'flight-start',data:{city:'manhattan'}},
    {name:'mode',data:{mode:'Classic'}},
    {name:'mission',data:{mission:'Checkpoints'}},
    {name:'mission-outcome',data:{mission:'Intercept',result:'complete',city:'sunset',time:12.4,run:'sunset · Momentum · Intercept · Waterfront · Medium · complete · 12.4s'}},
    {name:'difficulty',data:{level:'Hard',city:'manhattan'}},
    {name:'maker',data:{action:'custom',mission:'Checkpoints',city:'sunset'}}
  ])
  assert.equal(fetches.length,0)
})

test('a blocked tracker never throws into the game',async()=>{
  const blocked=browser({failScript:true})
  assert.doesNotThrow(()=>blocked.client.visit())
  assert.doesNotThrow(()=>blocked.client.track('mode',{mode:'Momentum'}))
  await settle()
  assert.equal(blocked.events.length,0)

  const throwing=browser()
  throwing.client.visit()
  await settle()
  throwing.env.umami.track=()=>{throw new Error('tracker')}
  assert.doesNotThrow(()=>throwing.client.track('mission-outcome',{mission:'Checkpoints',result:'complete'}))
})
