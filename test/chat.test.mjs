import {test} from 'node:test'
import assert from 'node:assert/strict'
import {main,fixture,habit,plan,clock,daily,change,commit} from './helpers.mjs'
import manifest from '../component/component.json' with {type:'json'}
import view from '../component/views/habits.json' with {type:'json'}
import connector from '../component/connector/habits.json' with {type:'json'}
import en from '../component/locales/en.json' with {type:'json'}
import zh from '../component/locales/zh-Hans.json' with {type:'json'}

const [summary]=view.chat
const read=(sdk,section='plans',fields={})=>main({section,...fields},sdk)
const fields=['title','date','zone','progress','streak']
test('The only Chat projection is an authorized overview with bilingual labels and no write action',()=>{
  assert.equal(manifest.minAidesVersion,'0.8.3')
  assert.deepEqual(view.chat,[{
    mode:'summary',connector:'habits',operation:'overview',layout:'list',fields:fields.map(f=>'items.'+f)
  }])
  const source=connector.operations.find(op=>op.id===summary.operation)
  assert.deepEqual(source.effects,['read'])
  assert.deepEqual(source.availability,['view','agent'])
  const columns=view.layout.find(n=>n.source==='plans').columns
  for(const table of [en,zh]) {
    for(const field of fields) {
      assert(['string','integer'].includes(source.output.properties.items.items.properties[field].type))
      assert(table[columns[field].label.slice('@l10n:'.length)])
    }
    assert(table[view.emptyState.slice('@l10n:'.length)])
    assert(table['connector.habits.name'])
  }
  assert.deepEqual(read(fixture([])),{items:[],revision:0})
  const sdk=fixture([{...habit,privateNote:'do not project'}])
  const {items:[row]}=read(sdk)
  assert.equal(row.privateNote,undefined)
  assert.equal(row.progress,'0 / 2 km')
  assert.equal(sdk.revision,0)
  sdk.operations.read=()=>{throw Error('Revoked')}
  assert.throws(()=>read(sdk),/Revoked/)
})
test('An observed partial check-in survives midnight without retargeting or double completion',()=>{
  const rows=[{...habit,plans:[{...plan,days:daily}]}]
  const sdk=fixture(rows,{...clock,now:'2026-03-10T03:59:00Z',today:'2026-03-10'})
  change(sdk,'add',{date:'2026-03-09',amount:1})
  const {items:[row],revision}=read(sdk,'today')
  assert.equal(row.date,'2026-03-09')
  assert.equal(row.zone,'America/New_York')
  assert.equal(row.progress,'1 / 2 km')
  const action=view.actions.find(a=>a.id==='check')
  assert.equal(action.operation,'prepare')
  assert.equal(action.input.date,'$row.date')
  const input={id:row.id,action:action.input.action,date:row.date,revision}
  const first=main(input,sdk)
  assert.equal(first.value,2)
  assert.equal(first.unit,'km')
  assert.equal(read(sdk).items[0].progress,row.progress)
  sdk.context={...sdk.context,now:'2026-03-10T04:00:01Z'}
  const duplicate=main(input,sdk)
  assert.deepEqual(first.proposal,duplicate.proposal)
  assert.deepEqual(first.proposal,{operation:'save',input:{records:first.records,revision}})
  commit(sdk,first.proposal)
  assert.throws(()=>commit(sdk,duplicate.proposal),/Conflict/)
  assert.throws(()=>main(input,sdk),/Conflict/)
  assert.throws(()=>main({...input,revision:sdk.revision},sdk),/Already recorded/)
  const previous=read(sdk,'history',{id:row.id,date:row.date}).items[0]
  assert.equal(previous.progress,'2 / 2 km')
  const today=read(sdk,'today').items[0]
  assert.equal(today.date,'2026-03-10')
  assert.equal(today.progress,'0 / 2 km')
})
test('A future plan cannot supply the current target or replace a historical unit',()=>{
  const sdk=fixture()
  change(sdk,'edit',{target:5000,unit:'m'})
  assert.equal(read(sdk).items[0].progress,'0 / 2 km')
  assert.equal(read(sdk,'history',{id:'walk',date:clock.today}).items[0].progress,'0 / 2 km')
  assert.equal(read(sdk,'history',{id:'walk',date:'2026-03-11'}).items[0].progress,'0 / 5000 m')
  const future={...habit,start:'2026-03-11',plans:[{...plan,from:'2026-03-11'}]}
  const [item]=read(fixture([future])).items
  assert.equal(item.progress,'—')
  assert(!Object.hasOwn(item,'rate'))
})
