import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {start} from '../src/game/routes/course.js'
import {summit,rings} from './checkpoints.js'

test('Summit Run waits on the roof, ignores later targets and counts a swept pass',()=>{
  const position=new Vector3(start.x,start.y+2,start.z)
  const {run,step}=summit({position})
  step(3)
  assert.equal(run.elapsed,0)
  position.fromArray(rings[1])
  step(1)
  assert.equal(run.mark,0)
  position.fromArray(rings[0]).x-=20
  step(1)
  position.x+=40
  step(.1)
  assert.deepEqual(run.splits,[205])
})

test('finish freezes the clock and retry clears progress and the previous flight path',()=>{
  const position=new Vector3(start.x,start.y+2,start.z)
  const {run,step,reset}=summit({position})
  for(const ring of rings){
    position.fromArray(ring)
    step(1)
  }
  assert.equal(run.state,'done')
  step(5)
  assert.equal(run.elapsed,rings.length)
  position.set(start.x,start.y+2,start.z)
  reset()
  step(1)
  assert.equal(run.state,'ready')
  assert.equal(run.mark,0)
  assert.deepEqual(run.splits,[])
})

test('the rail crossing rejects a near-side turn and a bypass above the deck',()=>{
  const position=new Vector3(start.x,start.y+2,start.z)
  const {run,step}=summit({position})
  const [x,y,z]=rings[1]
  position.fromArray(rings[0])
  step(1)
  position.set(x,y,z+2)
  step(1)
  assert.equal(run.mark,1)
  position.set(x,y+20,z+2)
  step(1)
  position.z=z-5
  step(1)
  assert.equal(run.mark,1)
  position.set(x,y,z-12)
  step(1)
  position.z=z+12
  step(.3)
  assert.equal(run.mark,2)
})

test('custom starts work vertically and the final orb ends the flight',()=>{
  const position=new Vector3(2,100,3)
  const made={start:position.clone(),orbs:[{x:2,y:150,z:3}]}
  const {run,step}=summit({position},made)
  position.y+=10
  step(1)
  assert.equal(run.state,'ready')
  position.y+=60
  step(1)
  assert.equal(run.state,'done')
  assert.deepEqual(run.splits,[67])
})
