import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {database} from '../test/d1.mjs'
import {board,topSpeed} from './courses.js'
import {MAX_SPEED} from './momentum.js'

// Swap the course list as the Worker's build does.
registerHooks({resolve:(id,context,next)=>id==='./courses.js'&&context.parentURL?.endsWith('/worker/race.js')?
  next(new URL('./deploy/courses.js',import.meta.url).href,context):next(id,context)})
const {race}=await import('../worker/race.js')

const origin='https://jet.example'
const env=()=>({PLAY:database(':memory:',['race']).db})
async function call(env,path,message){
  const body=message&&JSON.stringify(message)
  const response=await race(new Request(origin+path,body?{method:'POST',body,headers:{Origin:origin,
    'Content-Type':'application/json','Content-Length':String(body.length)}}:{}),env,Date.now(),null)
  return {status:response.status,data:await response.json()}
}
async function submit(env,course,splits,name='Bold Pilot'){
  const {data}=await call(env,'/race/start',{v:1,route:course.version})
  return call(env,'/race/submit',{v:1,route:course.version,id:crypto.randomUUID(),name,token:data.token,
    splits,input:'keyboard',physics:course.physics})
}
const honest=course=>{let t=0;return course.fastest.map(f=>t+=2*f+50)}

test('a finished run goes on its own city and difficulty board only',async()=>{
  const site=env()
  for(const city of ['sunset','manhattan']){
    const course=board(city,'Hard'), splits=honest(course)
    const sent=await submit(site,course,splits)
    assert.equal(sent.status,200)
    assert.equal(sent.data.rank.all,1)
    const top=await call(site,'/race/board?route='+course.version)
    assert.deepEqual(top.data.boards.all.rows.map(r=>[r.name,r.time]),[['Bold Pilot',splits.at(-1)]])
    const other=await call(site,'/race/board?route='+board(city,'Easy').version)
    assert.equal(other.data.boards.all.rows.length,0)
  }
})

test('runs faster than the suit, short runs and unknown courses are refused',async()=>{
  assert.ok(topSpeed>1.5*MAX_SPEED)
  const site=env(), course=board('sunset','Medium')
  assert.equal((await submit(site,course,course.rings.map((_,i)=>i+1))).status,400)
  assert.equal((await submit(site,course,honest(course).slice(1))).status,400)
  assert.equal((await call(site,'/race/board?route=loop-15-p2.5')).status,400)
})
