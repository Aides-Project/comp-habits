// Explicit opt-in smoke test. All writes go to a new, disposable debug workspace.
import {spawn,execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,readFileSync,realpathSync} from 'node:fs'
import {join,resolve,isAbsolute} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:net'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import c from '../component/connector/habits.json' with {type:'json'}
import habits from '../component/views/habits.json' with {type:'json'}
const path=process.argv[2], executable=process.env.AIDES_DEBUG_SERVER, cli=process.env.AIDES_COMPONENT_CLI
assert(path && executable && isAbsolute(executable) && cli && isAbsolute(cli))
const checked=JSON.parse(execFileSync(process.execPath,[cli,'verify',path,path+'.sha256','--json'],{encoding:'utf8'}))
assert.equal(checked.id,'habits')
const zip=readFileSync(path).toString('base64')
const dir=realpathSync(mkdtempSync(join(tmpdir(),'aides-host-')))
const data=join(dir,'workspace')
const listener=createServer().listen(0,'127.0.0.1')
await once(listener,'listening')
const address=listener.address()
assert(address&&typeof address!=='string')
const env={PATH:'/usr/bin:/bin:/usr/sbin:/sbin',HOME:dir,TMPDIR:dir,AIDES_DATA_DIR:data,AIDES_TEST_COMPONENT_ROOT:data,
  AIDES_MODEL_CACHE_DIR:join(dir,'weights'),AIDES_HOST:'127.0.0.1',AIDES_PORT:String(address.port)}
listener.close()
await once(listener,'close')
let child=spawn(resolve(executable),['serve'],{env,cwd:dir,stdio:'ignore'})
let stopped=once(child,'exit').catch(()=>[])
const interrupt=()=>child.kill('SIGTERM')
process.once('SIGINT',interrupt)
process.once('SIGTERM',interrupt)
let token=''
async function call(route:string,body?:unknown){
  const res=await fetch('http://127.0.0.1:'+address.port+'/api/v1/'+route,{
    redirect:'error',signal:AbortSignal.timeout(10000),method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}
  })
  assert(res.ok,route+' '+(body as any)?.action+' returned '+res.status)
  return res.json() as Promise<any>
}
try {
  for(let attempt=0;;attempt++){
    assert(child.exitCode===null&&child.pid&&attempt<100,'Debug server unavailable')
    if(await call('health').then(v=>v.status==='ok',()=>false)) break
    await delay(100)
  }
  const code=execFileSync(executable,['invite'],{env,cwd:dir,encoding:'utf8'}).trim()
  const pair=await call('pair',{name:'Isolated developer',code}); token=pair.token
  assert(token)
  const area=randomUUID().toUpperCase()
  await call('areas',{name:'Disposable area',icon:'book',id:area})
  const api=(action:string,fields={})=>call('components/manage',{action,...(['catalog','bind','invoke','approve','page','automate'].includes(action)?{hostCapabilities:{file:1,format:1,chatSummary:1}}:{}),...fields})
  const catalog=()=>api('catalog',{area})
  const edit=async(action:string,fields:object)=>api(action,{revision:(await catalog()).revision,...fields})
  const {workspaceID,installations}=await catalog()
  assert(workspaceID&&!installations.length)
  const {installation,generation}=await edit('install',{zip})
  assert(installation)
  await edit('join',{area,workspaceID,installation,generation})
  assert.equal((await catalog()).bindings.length,0)
  async function bind(kind:string,entry:string,fields={}){
    await edit('bind',{binding:{area,installation,kind,entry,enabled:true,...fields}})
    const row=(await catalog()).bindings.find((b:any)=>b.kind===kind&&b.entry===entry)
    assert(row)
    return row
  }
  await edit('createDataset',{area,installation,entry:'habits',name:'Synthetic habits'})
  const dataset=(await catalog()).datasets[0].id
  const connector=await bind('connector','habits',{dataset,operations:c.operations.map((o:any)=>o.id)})
  const view=await bind('view','habits',{connector:connector.id})
  const widget=await bind('widget','remaining',{connector:connector.id})
  await bind('skill','check-in',{connector:connector.id})
  console.log('Installed, bound on all surfaces')
  const base=(surface=view)=>({area,binding:surface.id,version:surface.version,presentationVersion:4})
  const invoke=(operation:string,input:any,source='',surface=view,requestID=randomUUID().toUpperCase())=>api('invoke',{...base(surface),operation,input,requestID,readOnly:!!source,...(source?{source}:{})})
  const expectOK=(response:any)=>{assert.equal(response.status,'ok');return response.data}
  const read=async(section='plans')=>expectOK(await invoke(section==='remaining'?'remaining':'overview',{section},section,section==='remaining'?widget:view))
  const stage=async(args:any)=>expectOK(await invoke('prepare',{id:'s1',revision:(await read()).revision,...args}))
  async function save(state:any,allow=true,id=randomUUID().toUpperCase()){
    const result=await invoke('save',{records:state.records,revision:state.revision},'',view,id)
    if(result.status==='waiting')return await api('approve',{...base(),approval:id,allow})
    return result
  }
  const write=async(args:any)=>expectOK(await save(await stage(args)))
  async function assertDenied(run:()=>Promise<any>) {
    const result=await run().catch(error=>{
      assert.match(error.message,/returned (400|403|404|409|410|422)$/)
      return {status:'denied'}
    })
    assert(['denied','failed','conflict'].includes(result.status))
  }
  await assertDenied(()=>api('page',{...base(),hostCapabilities:{file:1,format:1}}))
  assert.deepEqual((await api('page',base())).page.chat,habits.chat)
  console.log('Old client denied, chat summary declaration verified')
  const notices=()=>api('notices',{workspace:workspaceID})
  const dueTime=new Date(Date.now()+65000).toISOString().slice(11,16)
  await edit('automate',{binding:connector.id,name:'Private reminders',operation:'records',notice:'due',target:pair.deviceID,time:dueTime,trigger:'record',timeZone:'UTC',budget:12,input:{},preview:false})
  const d=new Date().toISOString().slice(0,10)
  assert.equal(d,new Date(Date.now()+95000).toISOString().slice(0,10),'Run outside the last 95 seconds of a UTC day')
  assert.equal((await read()).items.length,0)
  const create={action:'create',title:'Walk',zone:'UTC',start:new Date(Date.now()-7*86400000).toISOString().slice(0,10),mode:'count',target:3,unit:'km',remind:true,time:dueTime}
  const s=await stage(create)
  assert.equal(s.records.length,15)
  assert.equal((await save(s,false)).status,'denied')
  assert.equal((await read()).items.length,0)
  console.log('Declined proposal preserved the empty dataset')
  console.log('Save',expectOK(await save(s)))
  console.log('Waiting for event at',dueTime)
  let event
  for(let i=0;i<95;i++){
    const poll=await notices()
    if(poll.items?.length){
      assert.equal(poll.items.length,1)
      assert.equal(poll.items[0].title,'')
      event=poll.items[0].event
      break
    }
    await delay(1000)
  }
  assert(event)
  const target=await api('openNotice',{workspace:workspaceID,event})
  assert.equal(target.record,'s1.'+d)
  assert.equal(target.view,view.id)
  child.kill('SIGTERM')
  await stopped
  child=spawn(resolve(executable),['serve'],{env,cwd:dir,stdio:'ignore'})
  stopped=once(child,'exit').catch(()=>[])
  for(let attempt=0;;attempt++){
    assert(child.exitCode===null&&child.pid&&attempt<100,'Debug server unavailable after restart')
    if(await call('health').then(v=>v.status==='ok',()=>false)) break
    await delay(100)
  }
  assert.equal((await notices()).items.length,0)
  console.log('Private event routes once to exact row across restart')
  assert.equal((await read('today')).items[0].date,d)
  assert.equal((await read('remaining')).items[0].remaining,3)
  console.log('Widget and view open')
  const offers=(await invoke('overview',{section:'today'},'today')).recordOffers
  assert.equal(offers.length,1)
  assert(!offers[0].fields.includes('plans'))
  const peerCode=execFileSync(executable,['invite'],{env,cwd:dir,encoding:'utf8'}).trim()
  const peer=await call('pair',{name:'Second device',code:peerCode})
  const first=await stage({action:'add',amount:1})
  token=peer.token
  const second=await stage({action:'add',amount:1})
  assert.equal(second.revision,first.revision)
  assert.equal((await notices()).items.length,0)
  await assertDenied(()=>api('openNotice',{workspace:workspaceID,event}))
  token=pair.token
  const id=randomUUID().toUpperCase()
  expectOK(await save(first,true,id))
  expectOK(await save(first,true,id))
  token=peer.token
  await assertDenied(()=>save(second))
  const partial=(await read()).items[0]
  assert.equal(partial.count,1)
  assert.equal(partial.progress,'1 / 3 km')
  assert.equal(partial.date,d)
  assert.equal(partial.zone,'UTC')
  token=pair.token
  console.log('Two paired clients, stale change rejected, replay idempotent')
  console.log('Check',await write({action:'check',date:partial.date}))
  assert.equal((await read()).items[0].progress,'3 / 3 km')
  assert.equal((await read('remaining')).items.length,0)
  console.log('Undo',await write({action:'undo'}))
  assert.equal((await read('remaining')).items[0].remaining,2)
  await write({action:'check',date:new Date(Date.now()-86400000).toISOString().slice(0,10)})
  assert.equal((await read()).items[0].streak,1)
  await write({action:'edit',target:6})
  assert.equal((await read()).items[0].target,6)
  const alarmRows=async()=>expectOK(await invoke('records',{filter:{alarm:true},sort:'date',limit:100},'notices')).items
  assert.equal((await alarmRows()).length,14)
  await write({action:'pause'})
  assert.equal((await alarmRows()).length,0)
  assert.equal((await read('remaining')).items.length,0)
  await write({action:'resume'})
  assert.equal((await read('remaining')).items[0].remaining,2)
  await write({action:'archive'})
  assert.equal((await read()).items[0].state,'archived')
  assert.equal((await read('calendar')).items.length,7)
  console.log('Lifecycle complete')
  const other=randomUUID().toUpperCase()
  await call('areas',{name:'Second area',icon:'book',id:other})
  await edit('join',{area:other,workspaceID,installation,generation})
  await assertDenied(()=>edit('bind',{binding:{area:other,installation,kind:'connector',entry:'habits',enabled:true,dataset,operations:['records']}}))
  await edit('leave',{area:other,workspaceID,installation,generation})
  await edit('areaEnabled',{area,workspaceID,enabled:false})
  await assertDenied(()=>invoke('overview',{section:'today'},'today'))
  assert.equal((await notices()).items.length,0)
  await edit('areaEnabled',{area,workspaceID,enabled:true})
  await assertDenied(()=>invoke('overview',{section:'today'},'today'))
  await edit('remove',{binding:connector.id})
  await assertDenied(()=>invoke('remaining',{section:'remaining'},'remaining',widget))
  console.log('Area isolation, disabled access, stale page and revoked binding checked')
  await edit('leave',{area,workspaceID,installation,generation})
  await edit('uninstall',{installation})
  const final=await catalog()
  assert(!final.installations.length&&!final.bindings.length)
  assert(final.datasets.some((s:any)=>s.id===dataset))
  console.log('Removed, dataset retained')
}finally{
  if(child.exitCode===null) {
    child.kill('SIGTERM')
    const timer=setTimeout(()=>child.kill('SIGKILL'),5000)
    await stopped
    clearTimeout(timer)
  }
  rmSync(dir,{recursive:true,force:true})
}
