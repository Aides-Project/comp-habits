import {test} from 'node:test'
import assert from 'node:assert/strict'
import {main,fixture,change,clock,daily} from './helpers.mjs'
import manifest from '../component/component.json' with {type:'json'}
import view from '../component/views/habits.json' with {type:'json'}
import widget from '../component/widgets/remaining.json' with {type:'json'}
import connector from '../component/connector/habits.json' with {type:'json'}
import en from '../component/locales/en.json' with {type:'json'}
import zh from '../component/locales/zh-Hans.json' with {type:'json'}
const slots=sdk=>sdk.rows.filter(r=>r.alarm)
const options={title:'Walk',zone:'America/New_York',time:'09:15',remind:true,mode:'count',target:3,unit:'km'}
test('Only opted-in scheduled days generate dated slots, pause and archive invalidate them',()=>{
  const sdk=fixture([])
  change(sdk,'create',{...options,days:['1','3','5']})
  assert.equal(slots(sdk).length,6)
  assert(slots(sdk).every(row=>row.time==='09:15'&&row.zone===options.zone))
  change(sdk,'pause')
  assert.equal(slots(sdk).length,0)
  change(sdk,'resume')
  assert.equal(slots(sdk).length,6)
  change(sdk,'archive')
  assert.equal(slots(sdk).length,0)
  change(sdk,'resume')
  change(sdk,'edit',{remind:false})
  assert.equal(slots(sdk).length,0)
  assert.equal(connector.notices[0].when.alarm,true)
})
test('Unchanged future reminders retain identity and version, restart and undo do not duplicate slots',()=>{
  let sdk=fixture([])
  change(sdk,'create',options)
  assert.equal(slots(sdk).length,14)
  const first=slots(sdk)[0]
  assert.equal(change(sdk,'add',{amount:1}).records.length,1)
  assert.equal(slots(sdk).length,14)
  change(sdk,'check')
  sdk=fixture(sdk.rows)
  assert.equal(slots(sdk).length,13)
  assert(slots(sdk).every(x=>x.version===1))
  change(sdk,'undo')
  assert.equal(slots(sdk).length,14)
  assert.equal(slots(sdk)[0].id,first.id)
  sdk.context={...clock,now:'2026-03-10T14:00:00Z'}
  change(sdk,'edit',{days:daily})
  assert.equal(slots(sdk).length,14)
  assert.equal(new Set(sdk.rows.map(row=>row.id)).size,sdk.rows.length)
  assert.equal(slots(sdk).at(-1).date,'2026-03-23')
})
test('The widget projects only remaining items with the same day keys as the view',()=>{
  const sdk=fixture([])
  change(sdk,'create',options)
  const [item]=main(widget.dataSources[0].input,sdk).items
  const [viewItem]=main(view.dataSources[0].input,sdk).items
  assert.equal(item.dayKey,viewItem.dayKey)
  assert.equal(item.balance,'3 km')
  assert.equal(widget.layout[0].title,undefined)
  assert.deepEqual(widget.layout[0].fields,['title','balance'])
  assert.equal(widget.target,manifest.views[0].id)
  assert.deepEqual(Object.keys(item).sort(),['balance','date','dayKey','id','remaining','title','unit'])
  change(sdk,'check')
  assert.deepEqual(main(widget.dataSources[0].input,sdk),{items:[]})
  assert.equal(connector.operations.filter(o=>o.availability.includes('widget')).length,1)
  assert(!widget.actions)
})
test('Native controls and the shared staged write are bilingual and use no alternate mutation path',()=>{
  assert.deepEqual(Object.keys(en).sort(),Object.keys(zh).sort())
  for (const key of Object.keys(en)) assert(en[key]&&zh[key])
  assert.equal(view.presentationVersion,4)
  assert.deepEqual(view.actions.find(a=>a.operation==='save').input,{records:'$result.records',revision:'$result.revision'})
  assert.equal(connector.operations.find(o=>o.id==='prepare').execution.proposes,'save')
  assert.equal(connector.operations.filter(o=>o.effects.some(x=>x!=='read')).length,1)
})
