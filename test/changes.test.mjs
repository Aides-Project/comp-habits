import {test} from 'node:test'
import assert from 'node:assert/strict'
import {main,change,commit,habit,clock,data,fixture,daily} from './helpers.mjs'

test('Two devices stage the same day, one revision wins and a replay cannot double-add',()=>{
  const sdk=fixture()
  const command={action:'add',id:'walk',revision:0,amount:1}
  const first=main(command,sdk), other=main(command,sdk)
  assert.deepEqual(first.proposal.input,{records:first.records,revision:first.revision})
  assert.equal(first.records[0].id,'walk.2026-03-09')
  commit(sdk,first.proposal)
  assert.throws(()=>commit(sdk,other.proposal),/Conflict/)
  assert.throws(()=>main(command,sdk),/Conflict/)
  const next=change(sdk,'add',{amount:2})
  assert.equal(next.records[0].version,1)
  assert.equal(next.records[0].count,3)
  assert.equal(sdk.rows.length,2)
  assert.equal(change(sdk,'undo').value,1)
  assert.throws(()=>change(sdk,'undo'))
})
test('Backfills recalculate streaks, undo removes the contribution and rest days are protected',()=>{
  const sdk=fixture([habit,...data(['2026-03-02','2026-03-06'])])
  const streak=()=>main({section:'plans'},sdk).items[0].streak
  assert.equal(streak(),1)
  change(sdk,'check',{date:'2026-03-04'})
  assert.equal(streak(),3)
  change(sdk,'undo',{date:'2026-03-04'})
  assert.equal(streak(),1)
  for(const date of ['2026-03-07','2026-03-11','2026-02-30','2026-02-27']) assert.throws(()=>change(sdk,'check',{date}))
})
test('Edit is prospective even when paused on the same day, resume preserves history',()=>{
  const sdk=fixture()
  change(sdk,'edit',{days:daily,target:4})
  assert.equal(change(sdk,'check').value,2)
  change(sdk,'pause')
  assert.throws(()=>change(sdk,'check'))
  sdk.context={...clock,now:'2026-03-10T12:00:00Z'}
  assert.equal(main({section:'today'},sdk).items.length,0)
  change(sdk,'resume')
  assert.equal(change(sdk,'check').value,4)
  assert.equal(main({section:'plans'},sdk).items[0].scheduled,4)
  assert.equal(change(sdk,'check',{date:'2026-03-06'}).value,2)
  change(sdk,'archive')
  assert.equal(main({section:'today'},sdk).items.length,0)
})
test('Creation is unique and check mode cannot accumulate or duplicate',()=>{
  const sdk=fixture([])
  change(sdk,'create',{title:'Walk',zone:'Australia/Sydney'})
  assert.throws(()=>change(sdk,'create',{title:'Walk'}))
  assert.throws(()=>change(sdk,'add',{amount:1}))
  assert.equal(change(sdk,'check').value,1)
  assert.throws(()=>change(sdk,'check'))
  assert.equal(change(sdk,'set',{amount:0}).value,0)
  assert.equal(sdk.rows.length,2)
})
test('Malformed zone, range, target, unit, time, and weekday are refused before staging',()=>{
  for(const invalid of [{zone:'Unknown'},{zone:'constructor'},{start:'2026-02-30'},{days:[]},{days:['3','3']},
    {mode:'count',unit:''},{mode:'count',unit:'km',target:0},{time:'24:00'},{end:'2025-01-01'},{id:'log.key'}]) {
    assert.throws(()=>change(fixture([]),'create',{title:'Drink',...invalid}))
  }
})
