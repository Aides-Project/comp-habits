import {test} from 'node:test'
import assert from 'node:assert/strict'
import {main,today,ordinal,stamp,plan,habit,clock,data,fixture,statistics,daily,due} from './helpers.mjs'
test('Monday, Wednesday, Friday exclude weekends and protect the pending Monday streak',()=>{
  const sdk=fixture([habit,...data(['2026-03-02','2026-03-04','2026-03-06'])])
  const [item]=main({section:'today'},sdk).items
  assert.deepEqual([item.date,item.remaining,item.streak,item.rate],['2026-03-09',2,3,.75])
  assert.equal(main({section:'calendar'},sdk).items.filter(r=>r.date<item.date).length,3)
  assert.equal(main({section:'history',id:'walk'},sdk).items[2].count,2)
})
test('Fixed habit zone survives a trip, spring forward and both fall hours',()=>{
  const day=now=>today(habit.zone,{...clock,now,timeZone:'Asia/Shanghai'})
  assert.equal(day('2026-03-08T04:59Z'),'2026-03-07')
  assert.equal(day('2026-03-08T07:00Z'),'2026-03-08')
  assert.equal(day('2026-03-09T04:00Z'),'2026-03-09')
  assert.equal(day('2026-11-01T05:30Z'),day('2026-11-01T06:30Z'))
  assert.equal(today('Asia/Kathmandu',{...clock,now:'2026-03-09T18:15Z'}),'2026-03-10')
  assert.throws(()=>today('Invalid/Zone',clock))
  assert.throws(()=>ordinal('2026-02-29'))
})
test('Paused, future and post-end dates are excluded, forward changes preserve targets',()=>{
  const h={...habit,plans:[plan,{...plan,from:'2026-03-06',state:'paused'},
    {...plan,from:'2026-03-09',days:daily,target:3,end:'2026-03-10'}]}
  const logs=new Map(data(['2026-03-02','2026-03-04','2026-03-09']).map(row=>[row.date,row]))
  assert.deepEqual(statistics(h,'2026-03-09',logs),{scheduled:3,done:2,streak:2})
  assert.deepEqual(statistics(h,'2026-03-11',logs),{scheduled:4,done:2,streak:0})
  assert.equal(statistics(h,'2026-03-01',logs).scheduled,0)
})
test('Whole weeks across leap years match direct enumeration',()=>{
  const from='2023-12-29'
  for (const days of [daily,['7'],plan.days]) {
    const h={...habit,start:from,plans:[{...plan,from,days}]}
    let count=0
    for(let n=ordinal(from);n<ordinal('2028-03-01');n++) {
      if (due(h,stamp(n))) count++
      assert.equal(statistics(h,stamp(n),new Map()).scheduled,count)
    }
  }
})
test('Pinned pagination never silently truncates or crosses a revision',()=>{
  const rows=[habit,...data(Array.from({length:501},(_,i)=>stamp(ordinal(plan.from)+i)))]
  const sdk=fixture(rows)
  assert.equal(main({section:'plans'},sdk).items[0].done,4)
  const read=sdk.operations.read
  sdk.operations.read=(id,q)=>{if(q.offset) sdk.revision++;return read(id,q)}
  assert.throws(()=>main({section:'plans'},sdk),/Conflict/)
})
test('A requested historical day projects that day only and never substitutes a rest day',()=>{
  const sdk=fixture([habit,...data(['2026-03-02','2026-03-04'])])
  const read=date=>main({section:'history',id:'walk',date},sdk).items
  assert.equal(read('2026-03-02').length,1)
  assert.equal(read('2026-03-02')[0].dayKey,'walk.2026-03-02')
  assert.equal(read('2026-03-03').length,0)
})
