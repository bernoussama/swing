import test from 'node:test'
import assert from 'node:assert/strict'
import {lesson} from './lesson.js'

const fly=(l,seconds,state)=>{for(let t=0;t<seconds;t+=.1) l.step(.1,{speed:0,boosting:false,caught:false,...state})}

test('each step waits for the pilot, and the drone waits for the chase',()=>{
  const l=lesson()
  fly(l,5,{});assert.equal(l.label,'1 of 4')
  fly(l,.1,{speed:20});assert.equal(l.label,'2 of 4')
  fly(l,.4,{speed:60,boosting:true});assert.equal(l.label,'2 of 4')
  fly(l,.6,{speed:90,boosting:true});assert.equal(l.label,'3 of 4')
  assert.equal(l.parked,true)
  fly(l,.1,{speed:1});assert.equal(l.label,'4 of 4')
  assert.equal(l.parked,false)
  l.retry();assert.equal(l.parked,false)
  fly(l,.1,{caught:true});assert.equal(l.over,false)
  fly(l,7,{});assert.equal(l.over,true)
})

test('retrying before the chase starts the lesson again',()=>{
  const l=lesson()
  fly(l,.1,{speed:20});l.retry()
  assert.equal(l.label,'1 of 4')
})
