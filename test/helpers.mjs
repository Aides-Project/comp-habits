import { readFileSync } from 'node:fs'
const code=readFileSync(new URL('../component/connector/scripts/habits.js',import.meta.url),'utf8')
export const {main,statistics,today,stamp,ordinal,weekday,due}=new Function('"use strict";'+code+'\nreturn {main,statistics,today,stamp,ordinal,weekday,due}')()
export const daily=['1','2','3','4','5','6','7']
export const plan={from:'2026-03-02',mode:'count',target:2,unit:'km',state:'active',days:['1','3','5'],end:''}
export const habit={kind:'habit',id:'walk',title:'Walk',zone:'America/New_York',start:plan.from,plans:[plan],remind:false,time:'09:00',version:1}
export const clock={now:'2026-03-09T14:00:00Z',timeZone:'UTC',today:'2026-03-09'}
export function data(days) {
  return days.map(date=>({kind:'day',owner:'walk',id:'walk.'+date,title:'Walk',zone:habit.zone,date,count:2,alarm:false,version:1}))
}
export function fixture(rows=[habit],context=clock) {
  const sdk={rows:structuredClone(rows),context,revision:0,operations:{read(id,request){
    if (id!=='records'||(request.revision!==undefined&&request.revision!==sdk.revision)) throw Error('Conflict')
    const found=sdk.rows.filter(row=>(!request.ids||request.ids.includes(row.id))&&
      Object.entries(request.filter||{}).every(([key,value])=>row[key]===value)&&
      (request.where||[]).every(({field,op,value})=>op==='gt'?row[field]>value:row[field]>=value))
    const items=found.slice(request.offset,request.offset+request.limit)
    return {items:structuredClone(items),revision:sdk.revision,total:found.length,partial:items.length<found.length}
  }}}
  return sdk
}
export function commit(sdk,proposal) {
  const {records,revision}=proposal.input
  if (proposal.operation!=='save'||sdk.revision!==revision) throw Error('Conflict')
  const map=new Map(sdk.rows.map(r=>[r.id,r]))
  for (const record of records) {
    if (map.get(record.id)?.version!==record.version) throw Error('Conflict')
    map.set(record.id,{...record,version:(record.version??0)+1})
  }
  sdk.revision++
  sdk.rows=[...map.values()]
}
export function change(sdk,action,fields={}) {
  const result=main({id:'walk',action,revision:sdk.revision,...fields},sdk)
  commit(sdk,result.proposal)
  return result
}
