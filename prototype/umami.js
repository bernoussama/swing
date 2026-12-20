// Jetverse analytics. Loads the supported tracker from
// https://stats.bernoussama.com/a.js on the production host only.

export const host='https://stats.bernoussama.com'
export const scriptSrc=host+'/a.js'
export const productionHost='jet.bernoussama.com'
export const websiteId='01a294e3-e641-714d-a04b-57792f664049'

const allowedEvents=new Set(['city','flight-start','mode','mission','mission-outcome','difficulty','maker'])

function trim(value){
  return typeof value==='string'?value.trim():''
}

// Build a tracker bound to one browser-like environment. Tests pass a fake.
export function createUmami(env=globalThis, options={}){
  const id=trim(options.websiteId??websiteId)
  const src=options.scriptSrc??scriptSrc
  const liveHost=options.productionHost??productionHost
  const enabled=!!id && env.location?.hostname===liveHost
  const queue=[]
  let loading=false

  function ready(){
    return typeof env.umami?.track==='function'
  }

  function flush(){
    if(!ready()) return
    while(queue.length){
      const [name,data]=queue.shift()
      try{env.umami.track(name,data)}catch{}
    }
  }

  function load(){
    if(!enabled||loading||ready()) return
    loading=true
    try{
      const doc=env.document
      if(!doc?.createElement) return
      const existing=doc.querySelector?.('script[data-website-id]')
      if(existing){
        existing.addEventListener?.('load',flush)
        flush()
        return
      }
      const script=doc.createElement('script')
      script.defer=true
      script.src=src
      script.setAttribute('data-website-id',id)
      script.setAttribute('data-domains',liveHost)
      script.onload=flush
      script.onerror=()=>{}
      ;(doc.head||doc.documentElement||doc.body)?.appendChild(script)
    }catch{}
  }

  // The tracker records the visit itself when a.js loads.
  function visit(){
    load()
    flush()
  }

  function track(name,data){
    if(!enabled||!allowedEvents.has(name)) return
    load()
    queue.push(data===undefined?[name]:[name,data])
    flush()
  }

  return {enabled,visit,track,load}
}

const umami=createUmami()
export const enabled=umami.enabled
export const visit=umami.visit
export const track=umami.track
